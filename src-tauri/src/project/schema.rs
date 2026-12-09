use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectV1 {
    pub version: u32,
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub duration_ms: u64,
    pub source: SourceInfo,
    pub aspect: String,
    pub style: ProjectStyle,
    pub zoom: ZoomState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub export_defaults: Option<ExportDefaults>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub display_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectStyle {
    pub background: serde_json::Value,
    pub padding: f64,
    pub radius: f64,
    pub shadow: f64,
    pub cursor_scale: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoomState {
    pub segments: Vec<serde_json::Value>,
    pub params: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportDefaults {
    pub preset: String,
    pub fps: u32,
    pub quality: String,
}

pub fn new_project(
    id: String,
    name: String,
    source: SourceInfo,
    aspect: String,
) -> ProjectV1 {
    ProjectV1 {
        version: 1,
        id,
        name,
        created_at: chrono::Utc::now().to_rfc3339(),
        duration_ms: 0,
        source,
        aspect,
        style: ProjectStyle {
            background: serde_json::json!({ "type": "gradient", "id": "aurora" }),
            padding: 0.08,
            radius: 24.0,
            shadow: 0.6,
            cursor_scale: 1.0,
        },
        zoom: ZoomState {
            segments: vec![],
            params: serde_json::json!({
                "defaultScale": 2.0,
                "leadIn": 0.8,
                "holdAfter": 1.5,
                "mergeGap": 2.5,
                "minScale": 1.25,
                "maxScale": 3.0,
                "minDuration": 1.2,
                "zoomInSec": 0.7,
                "zoomOutSec": 1.0,
                "deadzone": 0.6
            }),
        },
        export_defaults: Some(ExportDefaults {
            preset: "1080p".into(),
            fps: 60,
            quality: "standard".into(),
        }),
    }
}
