# Presses keys on the X display as a keyboard would (harness.mjs press): XTest through ctypes, nothing to install.
# Each argument is a key by its X name, with modifiers before it: Tab, Return, space, shift+Tab. With down: or up:
# before it, the key is only pressed or only let go, so it can be held while something happens. The mouse: move:X,Y puts
# the pointer there on the screen, down:mouse and up:mouse press and let go its left button.
import ctypes
import sys
import time

MODIFIERS = {"shift": "Shift_L", "ctrl": "Control_L", "alt": "Alt_L"}
BETWEEN_S = 0.1
MOUSE = "mouse"
LEFT_BUTTON = 1

x11 = ctypes.CDLL("libX11.so.6")
xtst = ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XStringToKeysym.restype = ctypes.c_ulong
x11.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
x11.XFlush.argtypes = [ctypes.c_void_p]
xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]

display = x11.XOpenDisplay(None)
for chord in sys.argv[1:]:
    only, _, keys = chord.rpartition(":")
    if only == "move" or keys == MOUSE:
        if only == "move":
            x, y = (int(v) for v in keys.split(","))
            xtst.XTestFakeMotionEvent(display, -1, x, y, 0)
        else:
            xtst.XTestFakeButtonEvent(display, LEFT_BUTTON, only == "down", 0)
        x11.XFlush(display)
        time.sleep(BETWEEN_S)
        continue
    codes = [x11.XKeysymToKeycode(display, x11.XStringToKeysym(MODIFIERS.get(name, name).encode())) for name in keys.split("+")]
    for down, order in ((1, codes), (0, codes[::-1])):
        if only and only != ("down" if down else "up"):
            continue
        for code in order:
            xtst.XTestFakeKeyEvent(display, code, down, 0)
        x11.XFlush(display)
        time.sleep(BETWEEN_S)
