# The Jupyter image from Quay.io, pinned to a dated tag so training does not change by itself
FROM quay.io/jupyter/scipy-notebook:2026-11-16

# Switch to root to install additional packages
USER root

COPY constraints.txt /tmp/constraints.txt
# Empty (--build-arg PIP_CONSTRAINTS=) installs the newest versions, to regenerate constraints.txt.
ARG PIP_CONSTRAINTS=/tmp/constraints.txt

# 1. Install build dependencies needed to compile ONNX wheel efficiently,
#    then install Python packages without saving a heavy cache directory.
#    We force the CPU version of PyTorch to avoid massive CUDA binaries.
#    Versions come from constraints.txt only: the exact version of every package pip installs,
#    direct or not (torch and transformers come with sentence_transformers). With the dated base
#    image, a rebuild gives the same training environment.
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    && pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu \
    ${PIP_CONSTRAINTS:+-c $PIP_CONSTRAINTS} \
    scikit-learn \
    faiss-cpu \
    skl2onnx \
    onnxruntime \
    onnx \
    hf_xet \
    sentence_transformers \
    && apt-get purge -y --auto-remove build-essential cmake \
    && rm -rf /var/lib/apt/lists/*

# Switch back to the default user to run the notebook
USER jovyan

# Expose the port Jupyter Notebook runs on
EXPOSE 8989

# Command to run Jupyter Notebook
CMD ["start-notebook.sh", "--NotebookApp.token=''"]