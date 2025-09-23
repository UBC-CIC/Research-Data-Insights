import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
import {
  Box,
  Typography,
  TextField,
  Button,
  Paper,
  Collapse,
  IconButton,
  Snackbar,
  Alert,
} from "@mui/material";
import { Save, ExpandMore, ExpandLess } from "@mui/icons-material";
import WarningModal from "../../../components/WarningModal";
import { PageLoader } from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

export default function MemberPromptSettings() {
  const { agendaId } = useParams();
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();
  const [prompts, setPrompts] = useState({
    general_rag: { text: "", id: null },
    scoring: { text: "", id: null },
  });
  const [defaultPrompts, setDefaultPrompts] = useState({
    general_rag: { text: "", id: null },
    scoring: { text: "", id: null },
  });
  const [showDefaults, setShowDefaults] = useState({
    general_rag: false,
    scoring: false,
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPrompts();
  }, [agendaId]);

  const fetchPrompts = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/prompts`,
        {
          headers: {
            Authorization: token,
          },
        }
      );

      const promptsData = await response.json();
      console.log(promptsData);

      // Separate default and non-default prompts
      const userPrompts = {
        general_rag: { text: "", id: null },
        scoring: { text: "", id: null },
      };
      const defaultPromptsData = {
        general_rag: { text: "", id: null },
        scoring: { text: "", id: null },
      };

      promptsData.forEach((prompt) => {
        if (prompt.is_default) {
          defaultPromptsData[prompt.prompt_type] = {
            text: prompt.prompt_text,
            id: prompt.id_research_agenda_prompt,
          };
        } else {
          // Prioritize non-default (user) prompts
          userPrompts[prompt.prompt_type] = {
            text: prompt.prompt_text,
            id: prompt.id_research_agenda_prompt,
          };
        }
      });

      setPrompts(userPrompts);
      setDefaultPrompts(defaultPromptsData);
    } catch (error) {
      console.error("Error fetching prompts:", error);
    } finally {
      setLoading(false);
    }
  };

  const savePrompt = async (promptType, promptText) => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/prompts`,
        {
          method: "POST",
          headers: {
            Authorization: token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt_type: promptType,
            prompt_text: promptText,
            is_default: false,
          }),
        }
      );

      if (response.ok) {
        fetchPrompts(); // Refresh prompts
        showSnackbar(
          `${promptType
            .replace("_", " ")
            .toUpperCase()} prompt saved successfully!`,
          "success"
        );
      } else {
        throw new Error(`Failed to save prompt: ${response.status}`);
      }
    } catch (error) {
      console.error("Error saving prompt:", error);
      showSnackbar(
        `Failed to save ${promptType.replace("_", " ")} prompt: ${
          error.message
        }`,
        "error"
      );
    }
  };

  const handleConfirm = async () => {
    // Save only non-empty prompts
    const savePromises = [];

    if (prompts.general_rag.text.trim()) {
      savePromises.push(savePrompt("general_rag", prompts.general_rag.text));
    }

    if (prompts.scoring.text.trim()) {
      savePromises.push(savePrompt("scoring", prompts.scoring.text));
    }

    await Promise.all(savePromises);
    setModalOpen(false);
  };

  const updatePrompt = (type, value) => {
    setPrompts((prev) => ({
      ...prev,
      [type]: { ...prev[type], text: value },
    }));
  };

  const toggleDefaultVisibility = (type) => {
    setShowDefaults((prev) => ({
      ...prev,
      [type]: !prev[type],
    }));
  };

  if (loading) return <PageLoader message="Loading prompt settings..." />;

  return (
    <Box sx={{ p: 3 }}>
      <Typography
        variant="h4"
        sx={{ fontWeight: 600, color: "#1F2937", mb: 3 }}
      >
        Prompt Settings
      </Typography>

      <Paper sx={{ p: 3, mb: 3, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 2, color: "#374151" }}>
          General LLM-RAG Interaction Prompt
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          This controls the instructions given to the AI chat assistant.
          Changing it will change its behaviour.
        </Typography>

        {defaultPrompts.general_rag.text && (
          <>
            <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
              <Button
                variant="text"
                size="small"
                onClick={() => toggleDefaultVisibility("general_rag")}
                startIcon={
                  showDefaults.general_rag ? <ExpandLess /> : <ExpandMore />
                }
                sx={{
                  textTransform: "none",
                  color: "#6B7280",
                  fontSize: "0.875rem",
                  p: 0.5,
                }}
              >
                {showDefaults.general_rag ? "Hide" : "Show"} Default Prompt
                (Researcher Reccommendation)
              </Button>
            </Box>
            <Collapse in={showDefaults.general_rag}>
              <Box
                sx={{
                  mb: 3,
                  p: 2,
                  backgroundColor: "#F3F4F6",
                  borderRadius: 1,
                }}
              >
                <Typography
                  variant="subtitle2"
                  sx={{ mb: 1, color: "#6B7280" }}
                >
                  Default Prompt (Reference):
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    fontFamily: "monospace",
                    whiteSpace: "pre-wrap",
                    color: "#4B5563",
                    maxHeight: 150,
                    overflow: "auto",
                  }}
                >
                  {defaultPrompts.general_rag.text}
                </Typography>
              </Box>
            </Collapse>
          </>
        )}

        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.general_rag.text}
          onChange={(e) => updatePrompt("general_rag", e.target.value)}
          placeholder="Enter your custom system prompt here (leave empty to use default)..."
          inputProps={{ maxLength: 10000 }}
          helperText={`${prompts.general_rag.text.length}/10000 characters`}
          sx={{ mb: 2 }}
        />
      </Paper>

      <Paper sx={{ p: 3, mb: 3, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 2, color: "#374151" }}>
          Scoring Prompt
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          This controls the instructions given to the each of the AI scoring
          assistants used as context for aggregated scoring.
        </Typography>

        {defaultPrompts.scoring.text && (
          <>
            <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
              <Button
                variant="text"
                size="small"
                onClick={() => toggleDefaultVisibility("scoring")}
                startIcon={
                  showDefaults.scoring ? <ExpandLess /> : <ExpandMore />
                }
                sx={{
                  textTransform: "none",
                  color: "#6B7280",
                  fontSize: "0.875rem",
                  p: 0.5,
                }}
              >
                {showDefaults.scoring ? "Hide" : "Show"} Default Prompt
                (Researcher Reccommendation)
              </Button>
            </Box>
            <Collapse in={showDefaults.scoring}>
              <Box
                sx={{
                  mb: 3,
                  p: 2,
                  backgroundColor: "#F3F4F6",
                  borderRadius: 1,
                }}
              >
                <Typography
                  variant="subtitle2"
                  sx={{ mb: 1, color: "#6B7280" }}
                >
                  Default Prompt (Reference):
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    fontFamily: "monospace",
                    whiteSpace: "pre-wrap",
                    color: "#4B5563",
                    maxHeight: 150,
                    overflow: "auto",
                  }}
                >
                  {defaultPrompts.scoring.text}
                </Typography>
              </Box>
            </Collapse>
          </>
        )}

        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.scoring.text}
          onChange={(e) => updatePrompt("scoring", e.target.value)}
          placeholder="Enter your custom system prompt here (leave empty to use default)..."
          inputProps={{ maxLength: 10000 }}
          helperText={`${prompts.scoring.text.length}/10000 characters`}
          sx={{ mb: 2 }}
        />
      </Paper>

      <Box sx={{ display: "flex", gap: 2 }}>
        <Button
          variant="contained"
          startIcon={<Save />}
          onClick={() => setModalOpen(true)}
          sx={{
            backgroundColor: "#8B5CF6",
            borderRadius: 2,
            textTransform: "none",
            px: 3,
            "&:hover": {
              backgroundColor: "#7C3AED",
            },
          }}
        >
          Save Prompt Settings
        </Button>
      </Box>

      <WarningModal
        open={modalOpen}
        message={
          "These changes may effect AI behaviour for your LLM scoring and insights. Are you sure you want to continue?"
        }
        title={"Confirm Changes"}
        confirmText={"Confirm"}
        onConfirm={handleConfirm}
        onCancel={() => setModalOpen(false)}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={hideSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        sx={{
          zIndex: 99999,
          position: "fixed",
          "& .MuiSnackbar-root": {
            zIndex: 99999,
          },
          "& .MuiPaper-root": {
            backgroundColor: "white !important",
            color: "black !important",
            border: "1px solid #ccc !important",
            boxShadow: "0 4px 6px rgba(0, 0, 0, 0.1) !important",
          },
        }}
      >
        <Alert
          onClose={hideSnackbar}
          severity={snackbar.severity}
          variant="filled"
          sx={{
            width: "100%",
            minWidth: "300px",
            "& .MuiAlert-message": {
              fontWeight: 500,
            },
          }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
