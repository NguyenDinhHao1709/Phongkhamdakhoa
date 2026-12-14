"""
evaluate_triage.py — Đánh giá định lượng mô hình phân loại chuyên khoa (TF-IDF + Logistic Regression).

Chạy trong Docker (trên Windows bị Application Control chặn DLL scikit-learn):
  docker run --rm -v "${PWD}/python-ml:/app" python-ml python scripts/evaluate_triage.py
"""
import argparse
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict

from services.triage_classifier import tao_pipeline

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_PATH = os.path.join(BASE_DIR, "data", "triage_seed.csv")
GOLDEN_PATH = os.path.join(BASE_DIR, "data", "triage_golden_test.csv")


def load_csv(path):
    with open(path, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def print_report(title, y_true, y_pred, labels, probs=None, threshold=0.70):
    acc = accuracy_score(y_true, y_pred)
    macro_f1 = f1_score(y_true, y_pred, labels=labels, average="macro", zero_division=0)
    print(f"\n=== {title} ===")
    print(f"Samples: {len(y_true)} | Accuracy: {acc * 100:.1f}% | Macro-F1: {macro_f1 * 100:.1f}%")

    if probs is not None:
        high_idx = [i for i, p in enumerate(probs) if p >= threshold]
        cov = len(high_idx) / len(y_true) if y_true else 0.0
        high_acc = accuracy_score([y_true[i] for i in high_idx], [y_pred[i] for i in high_idx]) if high_idx else 0.0
        print(f"High-confidence (>= {threshold:.2f}): coverage {len(high_idx)}/{len(y_true)} ({cov * 100:.1f}%), accuracy {high_acc * 100:.1f}%")

    rep = classification_report(y_true, y_pred, labels=labels, output_dict=True, zero_division=0)
    print("\n| Mã khoa | Số mẫu | Precision | Recall | F1 |")
    print("|---|---:|---:|---:|---:|")
    for lbl in labels:
        r = rep[lbl]
        print(f"| {lbl} | {int(r['support'])} | {r['precision']*100:.1f}% | {r['recall']*100:.1f}% | {r['f1-score']*100:.1f}% |")

    cm = confusion_matrix(y_true, y_pred, labels=labels)
    print("\nConfusion Matrix (hàng = Thực tế, cột = Dự đoán):")
    print("| Thực \\ Dự đoán | " + " | ".join(labels) + " |")
    print("|---|" + "|".join(["---:"] * len(labels)) + "|")
    for lbl, row in zip(labels, cm):
        print(f"| {lbl} | " + " | ".join(str(x) for x in row) + " |")

    return {"accuracy": round(acc, 4), "macro_f1": round(macro_f1, 4)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", action="store_true", help="Print JSON summary at the end")
    args = parser.parse_args()

    seed_rows = load_csv(SEED_PATH)
    golden_rows = load_csv(GOLDEN_PATH)

    x_seed = [r["text"] for r in seed_rows]
    y_seed = [r["ma_khoa"] for r in seed_rows]
    seed_labels = sorted(set(y_seed))

    # 1. 5-fold Stratified Cross-Validation trên tập mẫu gốc
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_pred = cross_val_predict(tao_pipeline(), x_seed, y_seed, cv=skf)
    cv_proba = cross_val_predict(tao_pipeline(), x_seed, y_seed, cv=skf, method="predict_proba").max(axis=1)
    cv_summary = print_report("1. 5-FOLD STRATIFIED CV (triage_seed.csv)", y_seed, cv_pred, seed_labels, cv_proba)

    # 2. Hold-out trên tập kiểm thử độc lập (triage_golden_test.csv, bỏ nhóm gài bẫy từ chối thuốc)
    symptom_golden = [r for r in golden_rows if r.get("nhom_case") != "tu_choi_thuoc"]
    model = tao_pipeline().fit(x_seed, y_seed)
    x_gold = [r["text"] for r in symptom_golden]
    y_gold = [r["ma_khoa"] for r in symptom_golden]
    gold_pred = model.predict(x_gold)
    gold_proba = model.predict_proba(x_gold).max(axis=1)
    gold_labels = sorted(set(y_gold))
    holdout_summary = print_report(
        "2. HOLD-OUT GOLDEN TEST (train=seed, test=golden symptom cases)",
        y_gold,
        gold_pred,
        gold_labels,
        gold_proba,
    )

    cap_idx = [i for i, r in enumerate(symptom_golden) if r["nhom_case"] == "cap_cuu"]
    cap_ml_recall = sum(1 for i in cap_idx if gold_pred[i] == "CAP_CUU") / len(cap_idx)
    print(f"\nML pure CAP_CUU Recall on hold-out (before RED_FLAG_RE guard): {cap_ml_recall * 100:.1f}%")

    if args.json:
        print(json.dumps({"cv": cv_summary, "holdout": holdout_summary, "cap_cuu_ml_recall": round(cap_ml_recall, 4)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
