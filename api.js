const USE_LOCAL_FALLBACK = false;
const MAX_FILE_CHARS = 6000;

export async function ingestProjectSources(sourceFiles, githubUrl = "") {
  const formData = new FormData();

  sourceFiles.forEach((file) => {
    formData.append("files", file);
  });

  if (githubUrl.trim()) {
    formData.append("github_url", githubUrl.trim());
  }

  const response = await fetch("/ingest", {
    method: "POST",
    body: formData
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Project ingest failed.");
  }

  return data.files || [];
}

export function extractProjectContext(files, notes = "") {
  const packageJsonFile = findFile(files, "package.json");
  const requirementsFile = findFile(files, "requirements.txt");
  const pyprojectFile = findFile(files, "pyproject.toml");
  const readmeLikeFile = files.find((file) => /readme|description|about|overview/i.test(getBaseName(file.name)));
  const parsedPackageJson = packageJsonFile ? tryParseJson(packageJsonFile.content) : null;
  const pythonDependencies = [
    ...parseRequirements(requirementsFile?.content || ""),
    ...parsePyprojectDependencies(pyprojectFile?.content || "")
  ];
  const projectName = parsedPackageJson?.name || inferProjectName(files) || "Untitled Project";
  const description = parsedPackageJson?.description || extractDescription(readmeLikeFile?.content) || notes || "No description provided.";
  const scripts = parsedPackageJson?.scripts ? Object.entries(parsedPackageJson.scripts) : [];
  const dependencies = uniqueValues([
    ...collectDependencies(parsedPackageJson),
    ...pythonDependencies
  ]);
  const techStack = detectTechStack(files, parsedPackageJson);
  const pythonEntryPoint = inferPythonEntrypoint(files);

  const fileSummaries = files.map((file) => {
    const preview = file.content.slice(0, MAX_FILE_CHARS).trim();
    return {
      name: file.name,
      size: file.size,
      preview
    };
  });

  const summary = [
    `Project Name: ${projectName}`,
    `Description: ${description}`,
    `Files Uploaded: ${files.length}`,
    `Key Files: ${files.map((file) => file.name).join(", ") || "None"}`,
    `Tech Stack: ${techStack.join(", ") || "Not detected"}`,
    `Scripts: ${scripts.length ? scripts.map(([name, command]) => `${name}: ${command}`).join(" | ") : "None detected"}`,
    `Dependencies: ${dependencies.length ? dependencies.join(", ") : "None detected"}`,
    notes ? `Extra Notes: ${notes}` : ""
  ].filter(Boolean).join("\n");

  return {
    projectName,
    description,
    notes,
    techStack,
    scripts,
    dependencies,
    pythonEntryPoint,
    files: fileSummaries,
    summary
  };
}

function buildPrompt(projectContext) {
  const fileBlocks = projectContext.files
    .map((file) => `File: ${file.name}\nContent Preview:\n${file.preview}`)
    .join("\n\n---\n\n");

  return `
Create a professional README.md for this software project.

Project Name: ${projectContext.projectName}
Description: ${projectContext.description}
Tech Stack: ${projectContext.techStack.join(", ")}
Dependencies: ${projectContext.dependencies.join(", ")}
Scripts: ${projectContext.scripts.map(([name, command]) => `${name}: ${command}`).join(", ")}
Python Entrypoint: ${projectContext.pythonEntryPoint || ""}
Extra Notes: ${projectContext.notes}

Project Summary:
${projectContext.summary}

Project Files:
${fileBlocks}

Return only markdown.
  `.trim();
}

function buildLocalReadme(projectContext) {
  const installCommand = inferInstallCommand(projectContext);
  const usageCommand = inferUsageCommand(projectContext);
  const features = inferFeatures(projectContext);

  return `# ${projectContext.projectName}

## Description
${projectContext.description}

## Features
${features.map((item) => `- ${item}`).join("\n")}

## Tech Stack
${projectContext.techStack.length ? projectContext.techStack.join(", ") : "Add your stack details here."}

## Installation
\`\`\`bash
${installCommand}
\`\`\`

## Usage
\`\`\`bash
${usageCommand}
\`\`\`

## Project Structure
${projectContext.files.length ? projectContext.files.map((file) => `- \`${file.name}\``).join("\n") : "- Add your project files here"}

## Available Scripts
${projectContext.scripts.length
    ? projectContext.scripts.map(([name, command]) => `- \`${name}\`: \`${command}\``).join("\n")
    : "- No scripts were detected from the uploaded files."}

## Dependencies
${projectContext.dependencies.length
    ? projectContext.dependencies.map((item) => `- ${item}`).join("\n")
    : "- No dependencies were detected."}

## Notes
${projectContext.notes || "Add any extra setup or usage notes here."}
`.trim();
}

function inferInstallCommand(projectContext) {
  if (hasFile(projectContext.files, "package.json")) {
    return "npm install";
  }

  if (hasFile(projectContext.files, "requirements.txt")) {
    return "pip install -r requirements.txt";
  }

  if (hasFile(projectContext.files, "pyproject.toml")) {
    return "pip install .";
  }

  if (projectContext.files.some((file) => file.name.toLowerCase().endsWith(".py"))) {
    return "pip install -r requirements.txt";
  }

  return "Add your installation command here.";
}

function inferUsageCommand(projectContext) {
  const startScript = projectContext.scripts.find(([name]) => name === "start" || name === "dev");

  if (startScript) {
    return `npm run ${startScript[0]}`;
  }

  if (projectContext.pythonEntryPoint) {
    return `python ${projectContext.pythonEntryPoint}`;
  }

  return "Add your usage command here.";
}

function inferFeatures(projectContext) {
  const features = [
    "Generates README markdown from uploaded project files",
    "Extracts project context from code, JSON, text files, zip archives, and GitHub repositories",
    "Lets users copy the generated markdown or download it as README.md"
  ];

  if (projectContext.dependencies.length) {
    features.push("Detects dependencies and available scripts from package metadata");
  }

  if (projectContext.notes) {
    features.push("Supports extra project notes to improve generated output");
  }

  if (projectContext.files.some((file) => file.name.toLowerCase().endsWith(".py"))) {
    features.push("Understands Python project files and infers dependencies and entrypoints");
  }

  return features;
}

function inferProjectName(files) {
  const packageJsonFile = findFile(files, "package.json");
  if (packageJsonFile) {
    const parsed = tryParseJson(packageJsonFile.content);
    if (parsed?.name) {
      return parsed.name;
    }
  }

  const firstCodeFile = files.find((file) => /\.[a-z0-9]+$/i.test(getBaseName(file.name)));
  if (!firstCodeFile) {
    return "";
  }

  return getBaseName(firstCodeFile.name).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
}

function extractDescription(text = "") {
  const cleaned = text.trim();
  if (!cleaned) {
    return "";
  }
  return cleaned.split("\n").find((line) => line.trim())?.trim() || "";
}

function tryParseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function collectDependencies(packageJson) {
  if (!packageJson) {
    return [];
  }

  return [
    ...Object.keys(packageJson.dependencies || {}),
    ...Object.keys(packageJson.devDependencies || {})
  ];
}

function parseRequirements(content) {
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(/[<>=~!]/)[0].trim())
    .filter(Boolean);
}

function parsePyprojectDependencies(content) {
  const matches = [];
  const lines = content.split("\n");
  let inDependenciesBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line.startsWith("[project]") || line.startsWith("[tool.poetry.dependencies]")) {
      inDependenciesBlock = true;
      continue;
    }

    if (inDependenciesBlock && line.startsWith("[")) {
      inDependenciesBlock = false;
    }

    if (!inDependenciesBlock || !line) {
      continue;
    }

    if (line.startsWith("dependencies = [")) {
      continue;
    }

    const arrayMatch = line.match(/^"([^"]+)"/);
    if (arrayMatch) {
      matches.push(arrayMatch[1].split(/[<>=~!]/)[0].trim());
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9._-]+)\s*=/);
    if (kvMatch && kvMatch[1] !== "python") {
      matches.push(kvMatch[1].trim());
    }
  }

  return matches.filter(Boolean);
}

function uniqueValues(items) {
  return [...new Set(items)];
}

function inferPythonEntrypoint(files) {
  const preferred = ["app.py", "main.py", "run.py", "manage.py", "server.py"];
  const lowerToOriginal = new Map(files.map((file) => [getBaseName(file.name).toLowerCase(), file.name]));

  for (const candidate of preferred) {
    if (lowerToOriginal.has(candidate)) {
      return lowerToOriginal.get(candidate);
    }
  }

  const runnable = files.find((file) => {
    if (!file.name.toLowerCase().endsWith(".py")) {
      return false;
    }

    return /if __name__ == ["']__main__["']|app\.run\(|uvicorn\.run\(|Flask\(|FastAPI\(/.test(file.content);
  });

  return runnable?.name || "";
}

function detectTechStack(files, packageJson) {
  const stack = new Set();

  files.forEach((file) => {
    const lowerName = file.name.toLowerCase();
    const baseName = getBaseName(file.name).toLowerCase();
    const content = file.content;

    if (lowerName.endsWith(".html")) {
      stack.add("HTML");
    }
    if (lowerName.endsWith(".css")) {
      stack.add("CSS");
    }
    if (lowerName.endsWith(".js")) {
      stack.add("JavaScript");
    }
    if (lowerName.endsWith(".ts") || lowerName.endsWith(".tsx")) {
      stack.add("TypeScript");
    }
    if (lowerName.endsWith(".jsx")) {
      stack.add("React");
    }
    if (lowerName.endsWith(".py")) {
      stack.add("Python");
    }
    if (lowerName.endsWith(".json")) {
      stack.add("JSON");
    }
    if (baseName === "requirements.txt") {
      stack.add("Python");
    }
    if (baseName === "pyproject.toml") {
      stack.add("Python");
      stack.add("TOML");
    }
    if (/from\s+flask\s+import|import\s+flask|Flask\(/.test(content)) {
      stack.add("Flask");
    }
    if (/from\s+fastapi\s+import|import\s+fastapi|FastAPI\(/.test(content)) {
      stack.add("FastAPI");
    }
    if (/from\s+django|import\s+django/.test(content)) {
      stack.add("Django");
    }
  });

  if (packageJson?.dependencies?.react || packageJson?.devDependencies?.react) {
    stack.add("React");
  }
  if (packageJson?.dependencies?.express || packageJson?.devDependencies?.express) {
    stack.add("Express");
    stack.add("Node.js");
  }
  if (packageJson) {
    stack.add("Node.js");
  }

  return [...stack];
}

function getBaseName(path) {
  return path.split("/").pop()?.split("\\").pop() || path;
}

function findFile(files, targetName) {
  const lowerTarget = targetName.toLowerCase();
  return files.find((file) => getBaseName(file.name).toLowerCase() === lowerTarget);
}

function hasFile(files, targetName) {
  return Boolean(findFile(files, targetName));
}

export async function generateReadmeWithAI(projectContext) {
  const prompt = buildPrompt(projectContext);

  if (USE_LOCAL_FALLBACK) {
    return buildLocalReadme(projectContext);
  }

  const response = await fetch("/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ message: prompt })
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "README generation failed on the backend.");
  }

  if (!data.reply) {
    throw new Error("Backend response did not include generated markdown.");
  }

  return data.reply;
}
