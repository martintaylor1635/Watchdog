# Custom YOLO models

To detect objects that the built-in model does not know, put your own YOLO
detection models here as `.pt` or `.onnx` files. They appear in the
camera form without a restart, and the labels come from the model itself. A
file named `yolo26n.pt` replaces the built-in model.

Train one with Ultralytics:

```shell
yolo detect train model=yolo26n.pt data=my-dataset.yaml epochs=100
```

Then copy `runs/detect/train/weights/best.pt` here under a descriptive name,
such as `forklifts.pt`.

**Only use `.pt` files you trust.** Loading one can run code that is hidden
inside it. ONNX files do not have this problem, but they always run on the CPU,
also with the GPU image.
