# Security

## Telling us about a problem

Please open an [issue](https://github.com/abdumutalipabay0/itwalks/issues/new) that says only that you found a security problem and in which part, without the details. We answer there and agree with you on a private way for the rest. The newest release and the main branch get the fix.

## What itwalks does on your computer

- It runs on your computer and uploads nothing. There is no account and no key.
- The skill installs its Python packages on the first run, in exact versions with checksums. To draw the dog again it also needs `manifold3d`, in one exact version.
- `itwalks.py dog` downloads the finished robot dog once. The checksum of that ZIP comes with the skill, and another ZIP is refused.
- After a change to the dog, the scripts in its folder run as normal programs, without a sandbox. They are yours to read: [dog.py](dog/dog.py), [change.py](dog/change.py).
- `itwalks.py exam` runs a controller file only with `--trust`. Read a file that is not yours before you say it.
- Robot files are read as data. No command writes over a file that itwalks did not write.
- The program on the ESP32 opens a Wi-Fi of its own. It makes up the password on its first start and tells it only over the USB cable. It needs no internet.
