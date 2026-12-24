"""FOLO micro:bit V2, CircuitPython. No external libraries."""
import time
import board
import digitalio
import audiocore
import audiopwmio
import _bleio as ble


def output(pin):
    io = digitalio.DigitalInOut(pin)
    io.switch_to_output(value=False)
    return io


motors = [output(p) for p in (board.P13, board.P14, board.P15, board.P16)]
buttons = [digitalio.DigitalInOut(p) for p in (board.BTN_A, board.BTN_B)]
for button in buttons:
    button.switch_to_input(pull=digitalio.Pull.UP)

pcm = bytearray(24000)
speaker = audiopwmio.PWMAudioOut(board.P0)
sample = audiocore.RawSample(pcm, sample_rate=8000)
adapter = ble.adapter
adapter.enabled = True
adapter.name = "FOLO-1DC6"


def uuid(n):
    return ble.UUID(bytes((17, 200, 108, 75, 135, 119, 37, 140,
                           208, 66, 33, 23, n, 32, 95, 164)))


service = ble.Service(uuid(0))
Char = ble.Characteristic
control = Char.add_to_service(service, uuid(1), properties=Char.WRITE, max_length=2)
status = Char.add_to_service(service, uuid(2), properties=Char.READ, initial_value=b"?")
data = Char.add_to_service(service, uuid(3), properties=Char.WRITE, max_length=20)
commands = ble.CharacteristicBuffer(control, timeout=0.01, buffer_size=32)
packets = ble.CharacteristicBuffer(data, timeout=0.01, buffer_size=512)
advert = b"\x02\x01\x06\x0a\x09FOLO-1DC6"
state = b"?"
last = end = size = count = 0


def change(new):
    global state
    if state == new:
        return
    for motor in motors:
        motor.value = False
    if new != b"P" and speaker.playing:
        speaker.stop()
    for motor, directions in zip(motors, (b"Fqe", b"Bzc", b"Lqz", b"Rec")):
        if new in directions:
            motor.value = True
    state = new
    status.value = new


def reset(new):
    global size, count
    change(new)
    size = count = 0
    packets.reset_input_buffer()
    commands.reset_input_buffer()


def receive(frame):
    global count, size
    offset = frame[0] + 256 * frame[1]
    total = frame[2] + 256 * frame[3]
    if (offset != count or not count < total <= len(pcm)
            or size not in (0, total)):
        reset(b"E")
        return
    size = total
    n = min(16, size-count)
    pcm[count:count+n] = frame[4:4+n]
    count += n


def handle(cmd, now):
    global count, size, end
    if cmd == b"A0":
        reset(b"S")
    elif state in (b"?", b"!", b"E"):
        return
    elif cmd == b"U0":
        change(b"U")
        count = size = 0
    elif cmd == b"P1":
        if state != b"U" or not size or count != size:
            reset(b"E")
            return
        # Silence the tail so a shorter clip cannot leak a previous recording.
        for i in range(size, min(size + 256, len(pcm))):
            pcm[i] = 128
        change(b"P")
        speaker.play(sample)
        end = now + size/8000
    elif cmd != b"PK":
        key = cmd[:1]
        change(key if key in b"SFBLRqezcHWTV" else b"S")


try:
    while True:
        if not adapter.connected:
            reset(b"?")
            if not adapter.advertising:
                adapter.start_advertising(advert, connectable=True, interval=0.1)
            time.sleep(.02)
            continue
        now = time.monotonic()
        if not buttons[0].value or not buttons[1].value:
            reset(b"!")
            time.sleep(.01)
            continue
        if state not in (b"?", b"!", b"E") and now-last > .45:
            reset(b"?")
        if commands.in_waiting >= 2:
            cmd = commands.read(2)
            if cmd != b"P1":
                handle(cmd, now)
            last = now
        else:
            cmd = None
        while packets.in_waiting >= 20:
            frame = packets.read(20)
            if state == b"U":
                receive(frame)
                last = now
        if cmd == b"P1":
            handle(cmd, now)
        if state == b"P" and (now >= end or not speaker.playing):
            change(b"S")
        time.sleep(.001)
finally:
    for motor in motors:
        motor.value = False
    speaker.stop()
