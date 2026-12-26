#!/usr/bin/perl
# Serves the game folder to this computer only (127.0.0.1). Perl comes with every
# Mac, so there is nothing to install. Usage: perl tools/serve.pl <port>
use strict; use warnings;
use IO::Socket::INET;
use Cwd qw(abs_path);
use File::Basename qw(dirname);

my $port = shift || 8777;
my $root = abs_path(dirname(abs_path(__FILE__)) . '/..');
my %type = (html => 'text/html; charset=utf-8', js => 'text/javascript', mjs => 'text/javascript',
  css => 'text/css', json => 'application/json', wasm => 'application/wasm', svg => 'image/svg+xml',
  png => 'image/png', woff2 => 'font/woff2');

# The first two let the speech model use several processor cores. The third makes
# the browser refuse every connection to another computer, in background workers too.
my $rules = "Cross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\n" .
  "Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'\r\n";

my $server = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $port,
  Listen => 32, ReuseAddr => 1, Proto => 'tcp') or die "Port $port is busy: $!\n";
print "Squat Duel: http://localhost:$port\n";
$SIG{CHLD} = 'IGNORE'; $SIG{PIPE} = 'IGNORE';

while (1){
  my $c = $server->accept or next;
  my $pid = fork();
  if (!defined $pid || $pid){ close $c; next; }
  close $server; alarm 60;
  my $line = <$c> // ''; my $has = '';
  while (defined(my $h = <$c>)){ last if $h =~ /^\r?\n$/; $has = $1 if $h =~ /^If-None-Match:\s*(.*?)\s*$/i; }
  answer($c, $line, $has);
  close $c; exit 0;
}

sub answer {
  my ($c, $line, $has) = @_;
  my ($method, $path) = $line =~ m{^(GET|HEAD) (/[^ ?]*)\S* HTTP/} or return reply($c, '405 Not Allowed');
  $path =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
  $path .= 'index.html' if $path =~ m{/$};
  return reply($c, '404 Not Found') if $path =~ m{/\.|\0};        # no hidden files, no ../
  my $file = abs_path($root . $path);
  return reply($c, '404 Not Found') unless defined $file && index($file, "$root/") == 0 && -f $file;
  open(my $f, '<:raw', $file) or return reply($c, '404 Not Found');
  my ($ext) = $file =~ /\.(\w+)$/;
  my $mime = $type{lc($ext // '')} || 'application/octet-stream';
  binmode $c;
  # A name for this version of the file. The browser keeps a copy and only asks whether it is still the same.
  my $tag = '"' . join('-', (stat $f)[7, 9]) . '"';
  if ($has eq $tag){ print $c "HTTP/1.1 304 Not Modified\r\nETag: $tag\r\nCache-Control: no-cache\r\n${rules}Connection: close\r\n\r\n"; return; }
  print $c "HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nContent-Length: " . (-s $file) .
           "\r\nETag: $tag\r\nCache-Control: no-cache\r\n${rules}Connection: close\r\n\r\n";
  return if $method eq 'HEAD';
  my $buf; while (read($f, $buf, 65536)){ print $c $buf or last; }
}
sub reply { my ($c, $status) = @_; print $c "HTTP/1.1 $status\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"; }
