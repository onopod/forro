import sys
import time
from unittest.mock import Mock
from pathlib import Path

source = Path("firmware/code.py").read_text()
motors = [Mock() for i in range(4)]
speaker, status, commands, packets, sample = [Mock() for i in range(5)]
pcm = bytearray(24000)
exec(source[source.index('state = b"?"'):source.index('try:\n    while True:')])
frames = sys.stdin.buffer.read()
assert len(frames) == 20000
handle(b'A0', 0)
handle(b'F0', 0)
assert motors[0].value
handle(b'U0', 0)
assert not any(m.value for m in motors)
for i in range(0, len(frames), 20):
    receive(frames[i:i+20])
assert size == count == 16000 and pcm[100] > 128
handle(b'P1', 0)
assert state == b'P'
speaker.play.assert_called_once()
handle(b'S0', 0)
assert state == b'S'
handle(b'U0', 0)
receive(frames[20:40])
assert state == b'E'
handle(b'A0', 0)
handle(b'U0', 0)
receive(frames[:20])
handle(b'P1', 0)
assert state == b'E'
speaker.play.assert_called_once()
print('PASS: 1000 frames, movement stop, playback, cancellation, missing and incomplete packets')
