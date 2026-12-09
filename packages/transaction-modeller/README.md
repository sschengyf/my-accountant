# Transaction Modeller

Trains a per-bank ML classifier on labelled transaction data and exports it to ONNX for use by `js-bank-statement-categorizer`.

## Supported banks

- `asb`
- `anz`
- `kiwibank`

## Workflow

1. Place a labelled CSV in `notebooks/data/<bank>-labelled-YYYY-MM.csv` with columns: `Category`, `Payee`, `Memo`, `Tran Type`
2. Run the notebook and enter the bank name when prompted (e.g. `kiwibank`)
3. The notebook writes to `notebooks/models/`, which is gitignored (its files come from real data). Production models are no longer copied from here: `yarn workspace js-bank-statement-categorizer train-production` trains them with `train.py` and writes them to the categorizer's `models/`.

## Training script

`train.py <bank> <labelled.csv> <out-dir>` runs the notebook's training steps without prompts, on every row with a category, and writes `<bank>_transaction_classifier.onnx` and `<bank>_transaction_categories.json` (the class list) to `<out-dir>`. The categorizer's `eval train` and `train-production` steps run it in this image with the package mounted read-only:

```sh
docker run --rm -v $(pwd):/app:ro -v <data>/eval:/eval -v transaction-modeller-cache:/home/jovyan/.cache \
  --entrypoint python transaction-modeller /app/train.py asb /eval/time/asb/train.csv /eval/time/asb/model
```

## Commands

### Build docker image

```sh
docker build -t transaction-modeller .
```

The base image is a dated tag and `constraints.txt` holds the exact version of every Python package pip installs (the `Dockerfile` lists only the names), so a rebuild gives the same training environment. It was frozen on linux/arm64. To upgrade:

- One package: change its line in `constraints.txt` (and any dependency pip says no longer fits), rebuild.
- Everything, or a new base tag: change the tag in the `Dockerfile`, build with `--build-arg PIP_CONSTRAINTS=` (the newest versions), then write the image's `pip freeze` lines with `==` into `constraints.txt`:

  ```sh
  docker build --build-arg PIP_CONSTRAINTS= -t transaction-modeller .
  docker run --rm --entrypoint pip transaction-modeller freeze | grep '==' > constraints.txt   # then add back the header comment
  ```

Either way, rerun `eval-all` and compare the report with the last one.

### Run docker container with prior image

```sh
docker run -p 8989:8888 --rm -v $(pwd)/notebooks:/home/jovyan/work transaction-modeller
```
