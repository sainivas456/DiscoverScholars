import logging
import threading
from collections.abc import Callable

import numpy as np

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_model = None
_custom_embedder: Callable[[list[str]], np.ndarray] | None = None


def set_custom_embedder(fn: Callable[[list[str]], np.ndarray] | None) -> None:
    """Allow test suites to inject a fast deterministic embedder without loading PyTorch."""
    global _custom_embedder
    _custom_embedder = fn


def _detect_device() -> str:
    try:
        import torch

        if torch.backends.mps.is_available():
            return "mps"
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


def get_embedding_model():
    global _model
    if _model is None:
        with _lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                settings = get_settings()
                device = _detect_device()
                logger.info(
                    "Loading SentenceTransformer '%s' on device=%s",
                    settings.embedding_model_name,
                    device,
                )
                _model = SentenceTransformer(settings.embedding_model_name, device=device)
    return _model


def embed_texts(texts: list[str], batch_size: int = 64) -> np.ndarray:
    if not texts:
        return np.zeros((0, get_settings().embedding_dim), dtype=np.float32)

    if _custom_embedder is not None:
        vecs = np.asarray(_custom_embedder(texts), dtype=np.float32)
        norms = np.linalg.norm(vecs, axis=1, keepdims=True)
        norms = np.where(norms == 0, 1.0, norms)
        return vecs / norms

    model = get_embedding_model()
    vecs = model.encode(
        texts,
        batch_size=batch_size,
        show_progress_bar=False,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )
    return np.asarray(vecs, dtype=np.float32)


def embed_query(text: str) -> list[float]:
    vec = embed_texts([text])[0]
    return [float(x) for x in vec]


def build_paper_embedding_text(title: str, abstract: str, domain: str, topics: list[str]) -> str:
    topic_str = ", ".join(topics[:8])
    parts = [title.strip()]
    if domain:
        parts.append(f"Domain: {domain}")
    if topic_str:
        parts.append(f"Topics: {topic_str}")
    if abstract:
        parts.append(abstract.strip()[:1800])
    return ". ".join(p for p in parts if p)
