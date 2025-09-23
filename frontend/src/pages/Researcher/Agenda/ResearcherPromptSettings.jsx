import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
import {
  Box,
  Typography,
  TextField,
  Button,
  Paper,
  Checkbox,
  FormControlLabel,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Chip,
  Snackbar,
  Alert,
} from "@mui/material";
import { ExpandMore, Save } from "@mui/icons-material";
import WarningModal from "../../../components/WarningModal";
import { PageLoader } from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

export default function PromptSettings() {
  const { agendaId } = useParams();
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();
  const [prompts, setPrompts] = useState({
    general_rag: { text: "", isDefault: false, id: null },
    scoring: { text: "", isDefault: false, id: null },
  });
  const [promptHistory, setPromptHistory] = useState([]);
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
      const currentPrompts = promptsData.currentPrompts;
      const promptsHistory = promptsData.promptHistory;
      console.log(promptsHistory);

      // Group prompts by type
      const groupedPrompts = {
        general_rag: { text: "", isDefault: false, id: null },
        scoring: { text: "", isDefault: false, id: null },
      };

      currentPrompts.forEach((prompt) => {
        if (!groupedPrompts[prompt.prompt_type].text) {
          groupedPrompts[prompt.prompt_type] = {
            text: prompt.prompt_text,
            isDefault: prompt.is_default,
            id: prompt.id_research_agenda_prompt,
          };
        }
      });

      setPrompts(groupedPrompts);
      setPromptHistory(promptsHistory);
    } catch (error) {
      console.error("Error fetching prompts:", error);
    } finally {
      setLoading(false);
    }
  };

  const savePrompt = async (promptType, promptText, isDefault) => {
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
            is_default: isDefault,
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
    try {
      // Save all prompts
      await Promise.all([
        savePrompt(
          "general_rag",
          prompts.general_rag.text,
          prompts.general_rag.isDefault
        ),
        savePrompt("scoring", prompts.scoring.text, prompts.scoring.isDefault),
      ]);
      setModalOpen(false);
      showSnackbar("All prompt settings saved successfully!", "success");
    } catch (error) {
      console.error("Error saving prompts:", error);
      showSnackbar(`Failed to save prompt settings: ${error.message}`, "error");
      setModalOpen(false);
    }
  };

  const updatePrompt = (type, field, value) => {
    setPrompts((prev) => ({
      ...prev,
      [type]: { ...prev[type], [field]: value },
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
        <FormControlLabel
          control={
            <Checkbox
              checked={prompts.general_rag.isDefault}
              onChange={(e) =>
                updatePrompt("general_rag", "isDefault", e.target.checked)
              }
              sx={{
                color: "#8B5CF6",
                "&.Mui-checked": { color: "#8B5CF6" },
              }}
            />
          }
          label={<Typography variant="body1">Set Default Prompt</Typography>}
        />
        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.general_rag.text}
          onChange={(e) => updatePrompt("general_rag", "text", e.target.value)}
          placeholder="Enter your system prompt here..."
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
        <FormControlLabel
          control={
            <Checkbox
              checked={prompts.scoring.isDefault}
              onChange={(e) =>
                updatePrompt("scoring", "isDefault", e.target.checked)
              }
              sx={{
                color: "#8B5CF6",
                "&.Mui-checked": { color: "#8B5CF6" },
              }}
            />
          }
          label={<Typography variant="body1">Set Default Prompt</Typography>}
        />
        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.scoring.text}
          onChange={(e) => updatePrompt("scoring", "text", e.target.value)}
          placeholder="Enter your system prompt here..."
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

        {/* Test Snackbar Button */}
        <Button
          variant="outlined"
          onClick={() => {
            console.log("Test button clicked - Researcher");
            showSnackbar(
              "Test snackbar notification from Researcher!",
              "success"
            );
          }}
          sx={{
            borderRadius: 2,
            textTransform: "none",
            px: 3,
          }}
        >
          Test Notification
        </Button>
      </Box>

      <Paper sx={{ p: 3, my: 3, borderRadius: 2 }}>
        <Typography variant="h6" sx={{ mb: 2, color: "#374151" }}>
          Prompt History
        </Typography>
        {promptHistory.map((prompt) => (
          <Accordion key={prompt.id_research_agenda_prompt} sx={{ mb: 1 }}>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  flexWrap: "wrap",
                }}
              >
                <Typography>
                  {new Date(prompt.created_at).toLocaleDateString()}
                </Typography>
                <Chip label={prompt.prompt_type} size="small" />
                {prompt.is_default && (
                  <Chip label="Default" color="primary" size="small" />
                )}
                {prompt.first_name && prompt.last_name ? (
                  <Chip
                    label={`${prompt.first_name} ${prompt.last_name}`}
                    variant="outlined"
                    size="small"
                    sx={{ color: "#6B7280", borderColor: "#D1D5DB" }}
                  />
                ) : (
                  <Chip
                    label="System"
                    variant="outlined"
                    size="small"
                    sx={{ color: "#6B7280", borderColor: "#D1D5DB" }}
                  />
                )}
              </Box>
            </AccordionSummary>
            <AccordionDetails>
              <Box sx={{ mb: 2 }}>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 1 }}
                >
                  <strong>Created by:</strong>{" "}
                  {prompt.first_name && prompt.last_name
                    ? `${prompt.first_name} ${prompt.last_name} (${prompt.user_email})`
                    : "System"}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 1 }}
                >
                  <strong>Date:</strong>{" "}
                  {new Date(prompt.created_at).toLocaleDateString()} at{" "}
                  {new Date(prompt.created_at).toLocaleTimeString()}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2 }}
                >
                  <strong>Type:</strong> {prompt.prompt_type}{" "}
                  {prompt.is_default && "(Default)"}
                </Typography>
              </Box>
              <TextField
                fullWidth
                multiline
                rows={10}
                value={prompt.prompt_text}
                InputProps={{ readOnly: true }}
              />
            </AccordionDetails>
          </Accordion>
        ))}
      </Paper>

      <WarningModal
        open={modalOpen}
        message={
          "These changes may effect AI behaviour for LLM scoring and insights for yourself and all other collaborators. Are you sure you want to continue?"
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
