from flask import Flask, request, jsonify, send_from_directory
import io
import os
import re
import zipfile
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from dotenv import load_dotenv
from google import genai
from google.genai import types

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise RuntimeError("Missing GEMINI_API_KEY in environment.")

client = genai.Client(api_key=api_key)

SYSTEM_PROMPT = (
    "You are a technical writer. Given the following project code/description, "
    "generate a professional README.md with sections: Project Title, Description, "
    "Features, Installation, Usage, and License."
)

TEXT_EXTENSIONS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".json", ".md", ".txt", ".html",
    ".css", ".toml", ".yaml", ".yml", ".env", ".ini", ".cfg", ".sh",
    ".bat", ".ps1", ".java", ".go", ".rs", ".php", ".rb", ".sql"
}
TEXT_FILENAMES = {
    "package.json", "requirements.txt", "pyproject.toml", "readme", "readme.md",
    "dockerfile", ".gitignore", "makefile"
}
MAX_INGEST_BYTES = 2 * 1024 * 1024

app = Flask(__name__, static_folder=".", static_url_path="")


def handle_request(user_input: str) -> str:
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=0.4,
        ),
        contents=user_input,
    )

    text = getattr(response, "text", "") or ""
    if not text.strip():
        raise RuntimeError("Model returned an empty response.")
    return text.strip()


def is_supported_text_path(path: str) -> bool:
    lower = path.lower()
    name = Path(lower).name
    return Path(lower).suffix in TEXT_EXTENSIONS or name in TEXT_FILENAMES


def decode_text(data: bytes) -> str:
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="ignore")


def normalize_zip_name(name: str) -> str:
    cleaned = name.replace("\\", "/").strip("/")
    parts = cleaned.split("/")
    if len(parts) > 1 and parts[0] and all(part for part in parts[1:]):
        return "/".join(parts[1:])
    return cleaned


def build_file_record(name: str, content: str) -> dict:
    return {
        "name": name,
        "size": len(content.encode("utf-8", errors="ignore")),
        "type": "",
        "content": content,
    }


def extract_files_from_zip_bytes(zip_bytes: bytes) -> list[dict]:
    results = []
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue

            normalized = normalize_zip_name(member.filename)
            if not normalized or normalized.startswith("__MACOSX/"):
                continue
            if not is_supported_text_path(normalized):
                continue
            if member.file_size > MAX_INGEST_BYTES:
                continue

            with archive.open(member) as handle:
                content = decode_text(handle.read())
            results.append(build_file_record(normalized, content))

    return results


def parse_github_url(repo_url: str) -> tuple[str, str, str | None]:
    parsed = urlparse(repo_url.strip())
    if parsed.netloc not in {"github.com", "www.github.com"}:
        raise ValueError("Only public github.com repository URLs are supported.")

    parts = [part for part in parsed.path.strip("/").split("/") if part]
    if len(parts) < 2:
        raise ValueError("GitHub URL must include both owner and repository name.")

    owner = parts[0]
    repo = parts[1].removesuffix(".git")
    branch = None

    if len(parts) >= 4 and parts[2] == "tree":
        branch = "/".join(parts[3:])

    return owner, repo, branch


def download_github_repo_zip(owner: str, repo: str, branch: str | None) -> bytes:
    branches = [branch] if branch else ["main", "master"]
    headers = {"User-Agent": "AI-README-Studio"}

    for candidate in branches:
        url = f"https://codeload.github.com/{owner}/{repo}/zip/refs/heads/{candidate}"
        request_obj = Request(url, headers=headers)
        try:
            with urlopen(request_obj, timeout=20) as response:
                return response.read()
        except Exception:
            continue

    raise RuntimeError("Unable to download the GitHub repository zip. Check that the repo is public and the branch exists.")


def extract_github_files(repo_url: str) -> list[dict]:
    owner, repo, branch = parse_github_url(repo_url)
    zip_bytes = download_github_repo_zip(owner, repo, branch)
    files = extract_files_from_zip_bytes(zip_bytes)
    if not files:
        raise RuntimeError("No supported text files were found in the repository.")
    return files


def ingest_uploaded_files(uploaded_files) -> list[dict]:
    ingested = []

    for file_storage in uploaded_files:
        filename = file_storage.filename or ""
        if not filename:
            continue

        lower_name = filename.lower()
        raw_bytes = file_storage.read()

        if lower_name.endswith(".zip"):
            ingested.extend(extract_files_from_zip_bytes(raw_bytes))
            continue

        if is_supported_text_path(filename):
            ingested.append(build_file_record(filename, decode_text(raw_bytes)))

    return ingested


@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/<path:path>")
def static_files(path):
    return send_from_directory(".", path)


@app.route("/ingest", methods=["POST"])
def ingest():
    github_url = (request.form.get("github_url") or "").strip()
    uploaded_files = request.files.getlist("files")

    if not uploaded_files and not github_url:
        return jsonify({"error": "Provide files or a GitHub URL."}), 400

    try:
        files = ingest_uploaded_files(uploaded_files)
        if github_url:
            files.extend(extract_github_files(github_url))

        if not files:
            return jsonify({"error": "No supported text files were found."}), 400

        return jsonify({"files": files})
    except Exception as exc:
        print(f"Ingest failed: {exc}")
        return jsonify({"error": str(exc)}), 500


@app.route("/generate", methods=["POST"])
def generate():
    payload = request.get_json(silent=True) or {}
    user_msg = (payload.get("message") or "").strip()

    if not user_msg:
        return jsonify({"error": "message is required"}), 400

    try:
        reply = handle_request(user_msg)
        return jsonify({"reply": reply})
    except Exception as exc:
        print(f"README generation failed: {exc}")
        return jsonify({"error": str(exc)}), 500


if __name__ == "__main__":
    print("README generator running at http://127.0.0.1:5000")
    app.run(port=5000, debug=True)
