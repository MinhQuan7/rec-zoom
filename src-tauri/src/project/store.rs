use crate::project::schema::ProjectV1;
use std::fs;
use std::path::{Path, PathBuf};

pub fn projects_root(app_data: &Path) -> PathBuf {
    // Keep under app_data_dir so asset protocol $APPDATA/** can serve screen.mp4
    app_data.join("projects")
}

pub fn ensure_projects_dir(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())
}

pub fn project_dir(root: &Path, id: &str) -> Result<PathBuf, String> {
    validate_id(id)?;
    Ok(root.join(id))
}

pub fn validate_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.contains("..")
        || id.contains('/')
        || id.contains('\\')
        || id.chars().any(|c| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))
    {
        return Err("invalid project id".into());
    }
    Ok(())
}

pub fn canonicalize_under(root: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let root = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let path = if candidate.exists() {
        fs::canonicalize(candidate).map_err(|e| e.to_string())?
    } else {
        let parent = candidate.parent().ok_or("bad path")?;
        let file = candidate.file_name().ok_or("bad path")?;
        fs::canonicalize(parent).map_err(|e| e.to_string())?.join(file)
    };
    if !path.starts_with(&root) {
        return Err("path escapes projects directory".into());
    }
    Ok(path)
}

pub fn save_project(dir: &Path, project: &ProjectV1) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = dir.join("project.json");
    let json = serde_json::to_string_pretty(project).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub fn load_project(dir: &Path) -> Result<ProjectV1, String> {
    let path = dir.join("project.json");
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let project: ProjectV1 = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    if project.version != 1 {
        return Err(format!("unsupported project version {}", project.version));
    }
    Ok(project)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_escape_id() {
        assert!(validate_id("../x").is_err());
        assert!(validate_id("a/b").is_err());
        assert!(validate_id("ok-id_1").is_ok());
    }
}
