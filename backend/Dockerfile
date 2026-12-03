# Hugging Face Space (Docker SDK, free CPU). Serves the Hot / Cold API on port 7860.
FROM python:3.11-slim

RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY requirements.txt .
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .
USER user
ENV HOME=/home/user \
    HF_HOME=/home/user/.cache/huggingface \
    BANK_DIR=/home/user/bank \
    PORT=7860 \
    PYTHONUNBUFFERED=1

EXPOSE 7860
CMD ["python", "server.py"]
