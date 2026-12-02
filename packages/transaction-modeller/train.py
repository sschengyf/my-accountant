"""Trains one bank's classifier on a labelled CSV and exports it to ONNX.

Usage: python train.py <bank> <labelled.csv> <out-dir>

Same steps as the notebook (Payee + Memo + Tran Type text, MiniLM sentence embeddings,
logistic regression), but trains on every labelled row: evaluation holds out its own test set.
Rows without a category (transfers, unmatched rows) are dropped; evaluation clears the category
of transfers before writing train.csv. Prints counts only.
"""

import json
import os
import sys

import pandas as pd
import skl2onnx
from skl2onnx.common.data_types import FloatTensorType
from sentence_transformers import SentenceTransformer
from sklearn.linear_model import LogisticRegression

EMBEDDING_MODEL = 'all-MiniLM-L6-v2'


def transaction_context(df):
    # Same text as categorizer.ts transactionContext.
    return (df['Payee'].str.strip() + ' ' + df['Memo'].str.strip() + ' ' + df['Tran Type'].str.strip()).tolist()


def write_atomic(path, content):
    temp = f'{path}.{os.getpid()}.tmp'
    try:
        with open(temp, 'wb') as f:
            f.write(content)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.remove(temp)


def main(bank, labelled_path, out_dir):
    df = pd.read_csv(labelled_path, dtype=str, keep_default_na=False, encoding='utf-8-sig')
    df = df[df['Category'].str.strip() != '']
    categories = sorted(df['Category'].unique())
    print(f'{bank}: {len(df)} rows, {len(categories)} categories')
    if len(categories) < 2:
        sys.exit(f'{bank}: need at least 2 categories to train.')

    embedder = SentenceTransformer(EMBEDDING_MODEL)
    embeddings = embedder.encode(transaction_context(df), normalize_embeddings=True)

    clf = LogisticRegression(max_iter=1000)
    clf.fit(embeddings, df['Category'].tolist())

    onnx_model = skl2onnx.convert_sklearn(
        clf,
        initial_types=[('float_input', FloatTensorType([None, clf.n_features_in_]))],
        target_opset=13,
        options={'zipmap': False},
    )
    os.makedirs(out_dir, exist_ok=True)
    write_atomic(os.path.join(out_dir, f'{bank}_transaction_classifier.onnx'), onnx_model.SerializeToString())
    categories_json = json.dumps([str(c) for c in clf.classes_], ensure_ascii=False)
    write_atomic(os.path.join(out_dir, f'{bank}_transaction_categories.json'), categories_json.encode('utf-8'))
    print(f'{bank}: model written')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit('Usage: python train.py <bank> <labelled.csv> <out-dir>')
    main(*sys.argv[1:])
