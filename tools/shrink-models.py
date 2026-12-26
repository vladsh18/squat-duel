"""Makes the game's speech and face models smaller and quicker, from the published originals.
Nothing is trained, and the answers stay the same:

  encoder.onnx     Whisper's encoder reads 4 seconds, not 30, and prepares the sound for the decoder once
  decoder.onnx     its decoder works out word probabilities only where the game asks for them
  pieces.txt       the word pieces of its vocabulary, without the rest of tokenizer.json
  sface.onnx       SFace with two bytes per number instead of four, unpacked when it loads

Usage: python3 shrink-models.py <folder with the originals> <folder for the results>
The originals: encoder_model_int8.onnx, decoder_model_int8.onnx and tokenizer.json of Whisper base in
ONNX form, and face_recognition_sface_2021dec.onnx from OpenCV Zoo.
Needs Python with numpy and protobuf. The game itself never runs this.
"""
import json, sys
from pathlib import Path
import numpy as np
from google.protobuf import descriptor_pb2, descriptor_pool, message_factory

SECONDS, HEADS, LAYERS, WIDTH = 4, 8, 6, 512
WORDS = 128                                 # places the decoder keeps: more than the longest name needs

# ---- just enough of the ONNX file format; everything not listed is carried along untouched ----
def onnx_types():
    f = descriptor_pb2.FileDescriptorProto(name='onnx_lite.proto', package='lite', syntax='proto2')
    kinds = dict(int=3, float=2, bytes=12, str=9, i32=5)
    def message(name, /, **fields):
        m = f.message_type.add(name=name)
        for key, (number, kind, many) in fields.items():
            x = m.field.add(name=key, number=number, label=3 if many else 1)
            if kind in kinds: x.type = kinds[kind]
            else: x.type = 11; x.type_name = '.lite.' + kind
    message('Tensor', dims=(1, 'int', 1), data_type=(2, 'i32', 0), float_data=(4, 'float', 1), int32_data=(5, 'i32', 1), int64_data=(7, 'int', 1), name=(8, 'str', 0), raw_data=(9, 'bytes', 0))
    message('Attribute', name=(1, 'str', 0), f=(2, 'float', 0), i=(3, 'int', 0), t=(5, 'Tensor', 0), ints=(8, 'int', 1), type=(20, 'i32', 0))
    message('Node', input=(1, 'str', 1), output=(2, 'str', 1), name=(3, 'str', 0), op_type=(4, 'str', 0), attribute=(5, 'Attribute', 1), domain=(7, 'str', 0))
    message('Dim', dim_value=(1, 'int', 0), dim_param=(2, 'str', 0))
    message('Shape', dim=(1, 'Dim', 1))
    message('TensorType', elem_type=(1, 'i32', 0), shape=(2, 'Shape', 0))
    message('Type', tensor_type=(1, 'TensorType', 0))
    message('Value', name=(1, 'str', 0), type=(2, 'Type', 0))
    message('Graph', node=(1, 'Node', 1), name=(2, 'str', 0), initializer=(5, 'Tensor', 1), input=(11, 'Value', 1), output=(12, 'Value', 1), value_info=(13, 'Value', 1))
    message('Model', graph=(7, 'Graph', 0))
    pool = descriptor_pool.DescriptorPool(); pool.Add(f) if hasattr(pool, 'Add') else pool.AddSerializedFile(f.SerializeToString())
    make = lambda n: (message_factory.GetMessageClass if hasattr(message_factory, 'GetMessageClass') else message_factory.MessageFactory(pool).GetPrototype)(pool.FindMessageTypeByName('lite.' + n))
    return {n: make(n) for n in ('Tensor', 'Attribute', 'Node', 'Value', 'Model')}
T = onnx_types()
FLOAT, UINT8, INT8, INT64, HALF = 1, 2, 3, 7, 10
NUMPY = {FLOAT: np.float32, UINT8: np.uint8, INT8: np.int8, 6: np.int32, INT64: np.int64, 9: np.bool_, HALF: np.float16}

class Net:
    def __init__(self, path):
        self.model = T['Model'](); self.model.ParseFromString(Path(path).read_bytes()); self.g = self.model.graph
        del self.g.value_info[:]                                         # notes about the old shapes
        for n in [n for n in self.g.node if n.op_type == 'Constant']:    # treat constants like any other table
            t = self.g.initializer.add(); t.CopyFrom(n.attribute[0].t); t.name = n.output[0]
        self.keep(lambda n: n.op_type != 'Constant')
    def keep(self, wanted):
        nodes = [n for n in self.g.node if wanted(n)]; del self.g.node[:]; self.g.node.extend(nodes)
    def table(self, name):
        t = next(t for t in self.g.initializer if t.name == name)
        if t.HasField('raw_data'): a = np.frombuffer(t.raw_data, NUMPY[t.data_type])
        else: a = np.array(t.float_data or t.int32_data or t.int64_data, NUMPY[t.data_type])
        return a.reshape(tuple(t.dims))
    def put(self, name, a):
        a = np.ascontiguousarray(a); old = [t for t in self.g.initializer if t.name == name]
        t = old[0] if old else self.g.initializer.add(); t.Clear(); t.name = name
        t.data_type = next(k for k, v in NUMPY.items() if v == a.dtype); t.dims.extend(np.shape(a)); t.raw_data = a.tobytes()
        return name
    def add(self, op, inputs, output, **settings):
        n = self.g.node.add(op_type=op, name=output, input=inputs, output=[output])
        for k, v in settings.items():
            a = n.attribute.add(name=k)
            if isinstance(v, int): a.i = v; a.type = 2
            else: a.ints.extend(v); a.type = 7
        return output
    def makes(self, output): return next(n for n in self.g.node if output in n.output)
    def ends(self, which, values):                                       # values: [(name, type, dims)]
        ends = getattr(self.g, which); del ends[:]
        for name, kind, dims in values:
            v = ends.add(name=name); v.type.tensor_type.elem_type = kind
            for d in dims:
                x = v.type.tensor_type.shape.dim.add()
                if isinstance(d, str): x.dim_param = d
                else: x.dim_value = d
    def save(self, path):
        nodes, made = {o: n for n in self.g.node for o in n.output}, {}
        order, stack = [], [(o.name, False) for o in self.g.output]      # only what the answers need, in a valid order
        while stack:
            name, ready = stack.pop(); n = nodes.get(name)
            if n is None or (made.get(id(n)) and not ready): continue
            if ready: order.append(n); continue
            made[id(n)] = True; stack.append((name, True)); stack += [(i, False) for i in n.input]
        copies = [type(n).FromString(n.SerializeToString()) for n in order]; del self.g.node[:]; self.g.node.extend(copies)
        used = {i for n in copies for i in n.input}
        tables = [t for t in self.g.initializer if t.name in used]; copies = [type(t).FromString(t.SerializeToString()) for t in tables]
        del self.g.initializer[:]; self.g.initializer.extend(copies)
        Path(path).write_bytes(self.model.SerializeToString()); print(f'{path}: {Path(path).stat().st_size / 1e6:.1f} MB')

# ------------------------------------ speech ------------------------------------
def speech(source, result):
    ear, mouth = Net(source / 'encoder_model_int8.onnx'), Net(source / 'decoder_model_int8.onnx')
    positions = SECONDS * 50
    ear.put('embed_positions.weight', ear.table('embed_positions.weight')[:positions])

    # Each decoder layer turns the sound into "keys" and "values". They are the same for every
    # phrase, so the encoder makes them once and the decoder shares them between phrases.
    sound = []
    for i in range(LAYERS):
        here = f'/model/decoder/layers.{i}/encoder_attn/'
        def bring(name):                                                 # copy the steps that lead to `name` into the encoder
            for n in mouth.g.node:
                if name in n.output:
                    if any(name in m.output for m in ear.g.node): return
                    for x in n.input:
                        if x != 'encoder_hidden_states': bring(x)
                    ear.g.node.add().CopyFrom(n); return
            if name and not any(t.name == name for t in ear.g.initializer):
                ear.g.initializer.add().CopyFrom(next(t for t in mouth.g.initializer if t.name == name))
        keys, values = here + 'k_proj/MatMul_output_0', here + 'v_proj/Add_output_0'
        for made, short, turn in ((keys, f'keys{i}', [0, 2, 3, 1]), (values, f'values{i}', [0, 2, 1, 3])):
            bring(made)
            ear.add('Reshape', [made, ear.put('heads', np.array([1, positions, HEADS, WIDTH // HEADS], np.int64))], short + '_split')
            ear.add('Transpose', [short + '_split'], short, perm=turn); sound.append(short)
        scores, mixed = mouth.makes(here + 'MatMul_output_0'), mouth.makes(here + 'MatMul_1_output_0')
        # the question side keeps phrases and heads apart: [phrases, heads, words, 64]
        asked = mouth.makes(scores.input[0]); assert asked.op_type == 'Reshape'
        scores.input[0] = asked.input[0]; scores.input[1] = f'keys{i}'; mixed.input[1] = f'values{i}'
    for n in ear.g.node:
        for k, x in enumerate(n.input):
            if x == 'encoder_hidden_states': n.input[k] = 'last_hidden_state'
    shape = lambda s: [1, HEADS, WIDTH // HEADS, positions] if s[0] == 'k' else [1, HEADS, positions, WIDTH // HEADS]
    ear.ends('output', [(s, FLOAT, shape(s)) for s in sound])
    ear.ends('input', [('input_features', FLOAT, [1, 80, positions * 2])])
    ear.save(result / 'encoder.onnx')

    # Word probabilities, only at the places asked for: `places` counts through all phrases, one after the other.
    last = mouth.makes('logits'); states = last.input[0]
    mouth.keep(lambda n: 'logits' not in n.output)
    mouth.add('Reshape', [states, mouth.put('one_list', np.array([-1, WIDTH], np.int64))], 'every_place')
    mouth.add('Gather', ['every_place', 'places'], 'chosen', axis=0)
    vocabulary = 'model.decoder.embed_tokens.weight'
    mouth.put('vocabulary', mouth.table(vocabulary + '_quantized').T)
    def times(what, name):                                               # `what` x vocabulary, in whole numbers
        mouth.g.node.add(op_type='DynamicQuantizeLinear', name=name, input=[what], output=[name + '_small', name + '_scale', name + '_zero'])
        mouth.add('MatMulInteger', [name + '_small', 'vocabulary', name + '_zero', vocabulary + '_zero_point'], name + '_sums')
        mouth.add('Cast', [name + '_sums'], name + '_float', to=FLOAT); mouth.add('Mul', [name + '_scale', vocabulary + '_scale'], name + '_scales')
        return mouth.add('Mul', [name + '_float', name + '_scales'], name + '_part')
    # Whole numbers need a quarter of the memory. Rounding once lost two spoken commands in 344, so
    # what the rounding took away is multiplied as well; together they are as exact as fractions.
    first = times('chosen', 'first')
    mouth.add('DequantizeLinear', ['first_small', 'first_scale', 'first_zero'], 'rounded'); mouth.add('Sub', ['chosen', 'rounded'], 'lost')
    mouth.add('Add', [first, times('lost', 'second')], 'raw')
    # the same table turns words into numbers on the way in, so it is stored once
    look = next(n for n in mouth.g.node if n.op_type == 'Gather' and n.input[0] == vocabulary + '_quantized'); words, out = look.input[1], look.output[0]
    mouth.keep(lambda n: out not in n.output)
    mouth.add('Gather', ['vocabulary', words], 'words_turned', axis=1); mouth.add('Transpose', ['words_turned'], out, perm=[1, 2, 0])
    mouth.add('LogSoftmax', ['raw'], 'sure', axis=-1)
    mouth.put('model.decoder.embed_positions.weight', mouth.table('model.decoder.embed_positions.weight')[:WORDS])
    mouth.ends('output', [('sure', FLOAT, ['places', 51865])])
    mouth.ends('input', [('input_ids', INT64, ['phrases', 'words']), ('places', INT64, ['places'])] + [(s, FLOAT, shape(s)) for s in sound])
    mouth.save(result / 'decoder.onnx')

    # A word piece is two earlier pieces joined, and its number is 256 + its line in this list.
    file = json.loads((source / 'tokenizer.json').read_text()); pieces = [m if isinstance(m, str) else ' '.join(m) for m in file['model']['merges']]
    assert all(file['model']['vocab'][p.replace(' ', '')] == 256 + i for i, p in enumerate(pieces))
    (result / 'pieces.txt').write_text('\n'.join(pieces), encoding='utf8'); print(result / 'pieces.txt', (result / 'pieces.txt').stat().st_size)

# ------------------------------------ faces ------------------------------------
def faces(source, result):
    net = Net(source / 'face_recognition_sface_2021dec.onnx'); weights = [t.name for t in net.g.initializer]
    # The original lists its weights as questions too, which keeps the engine from tidying up the network.
    real = [v for v in net.g.input if v.name not in weights]; del net.g.input[:]; net.g.input.extend(real)
    for name in weights:
        a = net.table(name).copy(); net.put(name, a)
        if a.ndim < 2 or a.size < 2000: continue
        used = [(n, k) for n in net.g.node for k, x in enumerate(n.input) if x == name]
        net.put(name, a.astype(np.float16)); net.add('Cast', [name], name + '_full', to=FLOAT)
        for n, k in used: n.input[k] = name + '_full'
    net.save(result / 'sface.onnx')

if __name__ == '__main__':
    source, result = map(Path, sys.argv[1:3]); result.mkdir(exist_ok=True, parents=True)
    speech(source, result); faces(source, result)
