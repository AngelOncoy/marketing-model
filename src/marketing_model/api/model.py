"""Load the published adapter and run the notebook's generation settings."""

from hashlib import file_digest
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

BASE = "mistralai/Mistral-7B-Instruct-v0.2"
REVISION = "f34bdf28eac2f42ef39caa783a0790ca99ba9bc8"
RELEASE = "v5-local"
ADAPTER = "adaptador_qlora_v5"
URL = f"https://github.com/AngelOncoy/marketing-model/releases/download/{RELEASE}/{ADAPTER}.zip"
SHA256 = "222506be14ee3dd7cf404d957539657ce6abb76a1e2ce9d005c0a491ba551fee"
FILES = (
    "adapter_config.json", "adapter_model.safetensors", "chat_template.jinja",
    "special_tokens_map.json", "tokenizer.json", "tokenizer.model", "tokenizer_config.json",
)
MAX_NEW_TOKENS = 1536


def download_adapter(directory: Path) -> Path:
    archive = directory / f"{ADAPTER}.zip"
    with urlopen(URL, timeout=60) as source, archive.open("wb") as dest:
        copyfileobj(source, dest)
    with archive.open("rb") as file:
        if file_digest(file, "sha256").hexdigest() != SHA256:
            raise RuntimeError("El SHA-256 del adaptador no coincide con la Release.")
    target = directory / ADAPTER
    target.mkdir()
    with ZipFile(archive) as zipped:
        for name in FILES:
            with zipped.open(f"{ADAPTER}/{name}") as source, (target / name).open("wb") as dest:
                copyfileobj(source, dest)
    return target


class PromptTooLong(ValueError):
    pass


class TextProgress:
    """`generate` streamer that reports the text so far; an exception in the callback stops it."""

    def __init__(self, tokenizer, on_text, every=3):
        self.tokenizer, self.on_text, self.every = tokenizer, on_text, every
        self.tokens = None

    def put(self, value):
        if self.tokens is None:  # the first call carries the prompt
            self.tokens = []
            return
        self.tokens.extend(value.flatten().tolist())
        if len(self.tokens) % self.every == 0:
            self._report()

    def end(self):
        self._report()

    def _report(self):
        if self.tokens:
            self.on_text(self.tokenizer.decode(self.tokens, skip_special_tokens=True), len(self.tokens))


class CudaModel:
    def __init__(self):
        import torch
        from peft import PeftModel
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

        if not torch.cuda.is_available():
            raise RuntimeError("Se necesita una GPU NVIDIA y una instalación de PyTorch con CUDA.")
        self.torch = torch
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported(including_emulation=False) else torch.float16
        quant = BitsAndBytesConfig(
            load_in_4bit=True, bnb_4bit_quant_type="nf4",
            bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=dtype,
        )
        with TemporaryDirectory(prefix="corall-v5-") as temp:
            adapter = download_adapter(Path(temp))
            self.tokenizer = AutoTokenizer.from_pretrained(adapter)
            base = AutoModelForCausalLM.from_pretrained(
                BASE, revision=REVISION, quantization_config=quant,
                device_map={"": 0}, torch_dtype=dtype,
            )
            self.model = PeftModel.from_pretrained(base, adapter).eval()

    def encode(self, prompt):
        ids = self.tokenizer.apply_chat_template(
            [{"role": "user", "content": prompt}],
            add_generation_prompt=True, return_tensors="pt",
        )
        if ids.shape[1] > 3072 - MAX_NEW_TOKENS:
            raise PromptTooLong("El reporte excede el límite de tokens. Acórtalo y vuelve a intentar.")
        return ids.to("cuda:0"), ids.shape[1]

    def generate(self, ids, *, sample, on_text=None):
        torch = self.torch
        eos = self.tokenizer.eos_token_id
        settings = {"temperature": 0.7, "top_p": 0.9} if sample else {}
        if on_text:
            settings["streamer"] = TextProgress(self.tokenizer, on_text)
        with torch.inference_mode():
            output = self.model.generate(
                input_ids=ids, attention_mask=torch.ones_like(ids), pad_token_id=eos,
                eos_token_id=eos, max_new_tokens=MAX_NEW_TOKENS, do_sample=sample, **settings,
            )
        tokens = output[0, ids.shape[1]:].tolist()
        ended = eos in tokens
        if ended:
            tokens = tokens[:tokens.index(eos) + 1]
        return self.tokenizer.decode(tokens, skip_special_tokens=True), len(tokens), not ended and len(tokens) == MAX_NEW_TOKENS
