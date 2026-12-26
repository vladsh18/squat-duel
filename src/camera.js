// Opens the camera and the microphone, and loads the body tracker. Everything it
// loads is in the vendor folder: nothing comes from the internet.
import { FilesetResolver, PoseLandmarker, FaceLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const at = path => new URL(`../vendor/mediapipe/${path}`, import.meta.url).href;
const MODEL = 'pose_landmarker_full.task';

export async function openCamera(video){
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
  video.srcObject = stream;
  await video.play();
  return stream.getVideoTracks()[0]?.getSettings?.() ?? {};
}

// Asked for together with the camera so the browser shows its questions once, at
// the start. Playing without a microphone is fine, so a refusal is not an error.
export function openMicrophone(){
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
    .then(stream => ({ stream }), problem => ({ problem }));
}

const engine = () => FilesetResolver.forVisionTasks(at('').replace(/\/$/, ''));

export async function loadTracker(){
  const files = await engine();
  const make = delegate => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: at(MODEL), delegate }, runningMode: 'VIDEO', numPoses: 2 });
  let delegate = 'GPU', tracker;
  try { tracker = await make(delegate); }
  catch (problem){ console.warn('No graphics chip for tracking, using the processor.', problem); tracker = await make(delegate = 'CPU'); }
  // The first picture can take seconds; spend them now, before anyone stands still.
  const began = performance.now(), blank = new OffscreenCanvas(1280, 720);
  blank.getContext('2d').fillRect(0, 0, 1280, 720);
  tracker.detectForVideo(blank, began);
  return { tracker, about: { tracker: delegate, model: MODEL, warmupMs: Math.round(performance.now() - began) } };
}

// Sees eyes, smile and head turn, for the profile photo. Loaded only then.
export async function loadFaceMind(){
  return FaceLandmarker.createFromOptions(await engine(), {
    baseOptions: { modelAssetPath: at('face_landmarker.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
}
