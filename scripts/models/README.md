# PFM image models

These are compact experimental models developed for Ferroelectric Atlas. They operate on a **single grayscale contrast image**. All weights were trained here from random initialization using synthetic geometries and simulated noise. No third-party checkpoints or experimental scans were used for training. No accuracy on real PFM images has been established.

| Choice | Target | Output |
| --- | --- | --- |
| U-Net | Bright side of a two-level contrast map | One foreground score at each pixel |
| Ensemble ResHedNet | Pixels on either side of a change in the synthetic binary label across horizontal or vertical neighbors | Mean of three edge scores and their population standard deviation |

A wall band may be multiple pixels wide. Its area cannot be interpreted as a wall length, a physical width or the fraction of one polarization state. A small ensemble spread means the models agree, even when all three are wrong. Neither output is calibrated. Validate on representative, independently annotated scans before quantitative use. Phase wrapping, uncommon shapes, grayscale inversion, the image scale, drift, low amplitude, topographic contrast and single-state scans can all be sources of error. Use the physics mode for paired phase and amplitude measurements. Your image stays in the browser.

## Training and evaluation

From the repository root, in a Python 3.12 environment with PyTorch 2.5.1 (CPU), SciPy 1.17.0 and NumPy 2.3.5, run

```sh
python scripts/models/train.py
```

This script regenerates both weight bundles, `fixture.json` and `metrics.json`. CPU libraries and hardware can affect training results. The browser needs none of the Python dependencies.

- The generator constructs 2,048 training maps (seed 1000) and 256 independently generated test maps (seed 2000), each 48 × 48 pixels. Patterns include warped stripes, islands, smooth random fields and Voronoi grains. Blur, additive noise, row offsets, drift, periodic interference and outliers perturb the input while preserving clean training labels.
- The U-Net has two pooling levels with 4, 6 and 8 features, paired 3 × 3 convolutions, nearest-neighbor decoding and concatenated skip connections. Each residual HED model has three scales with 4, 6 and 8 features, additive residual paths, supervised side logits and learned 1 × 1 fusion. These are custom small architectures, with no claim of matching a published experimental model.
- The networks train for 10 epochs at batch size 32 using AdamW and cosine learning-rate decay from 0.007 to 0.0006. The objective combines binary cross-entropy with 0.6 times soft Dice loss, plus 0.16 times this objective for each HED side output. Seeds 31 (U-Net) and 71, 79 and 83 (HED) control initialization and minibatch order.
- [Held-out synthetic scores](metrics.json) use the PyTorch evaluation graph directly on synthetic floating-point maps with zero padding. Scores are thresholded at 0.5 after sigmoid and, for HED, averaging across members. IoU and Dice use pixel counts pooled over the whole test set with no postprocessing. The tasks have different targets. These scores test the simulation only.
- The app rescales grayscale intensities at the 2nd and 98th percentiles, clipping to [0, 1]. Equal percentiles fall back to the full range. Constant input is rejected. The app predicts in aligned tiles using a 24-pixel halo and mirrored scan borders. Grayscale quantization, border handling and any subsequent thresholding or area filtering can change the output.

## Browser format

Each `atlas-pfm-v1` JSON bundle holds an array of model graphs. The input has index 0 and layers are numbered starting at 1. Convolution weights use output channel, input channel, row, column order, with batch normalization folded into the weights and bias. Convolutions have stride one and symmetric zero padding. Max pooling and nearest-neighbor upsampling use a factor of two. Skip paths use channel concatenation or elementwise addition. The last layer emits logits. The parity fixture contains one 16 × 16 floating-point input and PyTorch scores for all four networks, before any tiling or image preprocessing.

## Background

- [Ronneberger, Fischer and Brox, U-Net](https://arxiv.org/abs/1505.04597)
- [Xie and Tu, Holistically-Nested Edge Detection](https://arxiv.org/abs/1504.06375)
- [Liu et al., real-time microscopy with an ensemble for ferroelastic wall detection](https://arxiv.org/abs/2206.11457)
