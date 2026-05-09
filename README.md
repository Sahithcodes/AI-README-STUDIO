# AI README Studio

## Description
The AI README Studio is a web-based application designed to streamline the creation of professional `README.md` files. By leveraging AI, it analyzes project source files, configuration files, zip archives, or public GitHub repositories to automatically extract key metadata, build project context, and generate a comprehensive and well-structured README. Users can then review, copy, or download the generated markdown.

## Features
*   **Intelligent README Generation**: Automatically creates professional `README.md` files based on project content.
*   **Versatile Input Sources**: Supports uploading individual project files (e.g., `.py`, `.js`, `.json`, `.md`, `.txt`, `.html`, `.css`, `.toml`, `.yaml`, `.yml`), `.zip` archives, or providing a public GitHub repository URL.
*   **Automated Context Extraction**: Extracts crucial project metadata such as project name, description, tech stack, dependencies, and available scripts.
*   **Interactive Web Interface**: Provides a user-friendly interface for file uploads, GitHub URL input, and adding supplementary project notes.
*   **Real-time Preview**: Renders a live markdown preview of the generated README for immediate review.
*   **Export Options**: Allows users to easily copy the generated markdown to their clipboard or download it as a `README.md` file.
*   **Dependency and Script Detection**: Identifies programming language dependencies (e.g., from `requirements.txt`, `package.json`, `pyproject.toml`) and available scripts.

## Tech Stack
*   **Backend**: Python, Flask
*   **Frontend**: JavaScript, HTML, CSS
*   **AI Integration**: Google Generative AI (Gemini API)

## Installation

To set up and run the AI README Studio locally, follow these steps:

1.  **Clone the Repository**:
    ```bash
    git clone <repository_url>
    cd api # Assuming 'api' is the repository directory name
    ```

2.  **Set up Python Environment**:
    It's recommended to use a virtual environment.
    ```bash
    python -m venv venv
    source venv/bin/activate  # On Windows: `venv\Scripts\activate`
    ```

3.  **Install Python Dependencies**:
    Install the necessary backend libraries.
    ```bash
    pip install Flask python-dotenv google-generativeai
    ```

4.  **Configure API Key**:
    The application requires a Google Gemini API key.
    *   Obtain a `GEMINI_API_KEY` from the Google AI Studio.
    *   Create a `.env` file in the root directory of the project (where `app.py` is located) and add your API key:
        ```
        GEMINI_API_KEY="YOUR_GEMINI_API_KEY_HERE"
        ```

## Usage

1.  **Start the Flask Server**:
    From the project root directory, run the Python application:
    ```bash
    python app.py
    ```
    The server will typically start on `http://127.0.0.1:5000`.

2.  **Access the Web Interface**:
    Open your web browser and navigate to `http://127.0.0.1:5000`.

3.  **Generate a README**:
    *   **Upload Files**: Drag and drop your project files or click to browse.
    *   **GitHub URL**: Enter the URL of a public GitHub repository.
    *   **Project Notes**: Add any additional context or specific instructions in the "Extra project notes" textarea.
    *   Click the "Generate README" button.

4.  **Review and Export**:
    The generated README will appear in the "Markdown Preview" section. You can then:
    *   Copy the markdown to your clipboard using the "Copy Markdown" button.
    *   Download the README as `README.md` using the "Download README.md" button.

## License
This project is not explicitly licensed. Please contact the author for licensing information.