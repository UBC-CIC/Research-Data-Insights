import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
import { Box, Typography, TextField, Button, Paper } from "@mui/material";
import { Save } from "@mui/icons-material";
import WarningModal from "../../../components/WarningModal";
import { PageLoader } from "../../../components/LoadingSpinner";

export default function MemberPromptSettings() {
  const { agendaId } = useParams();
  const [prompts, setPrompts] = useState({
    general_rag: { text: "", id: null },
    scoring: { text: "", id: null },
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

      // Group prompts by type
      const groupedPrompts = {
        general_rag: { text: "", id: null },
        scoring: { text: "", id: null },
      };

      promptsData.forEach((prompt) => {
        if (!groupedPrompts[prompt.prompt_type].text) {
          groupedPrompts[prompt.prompt_type] = {
            text: prompt.prompt_text,
            id: prompt.id_research_agenda_prompt,
          };
        }
      });

      setPrompts(groupedPrompts);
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
      }
    } catch (error) {
      console.error("Error saving prompt:", error);
    }
  };

  const handleConfirm = async () => {
    // Save all prompts
    await Promise.all([
      savePrompt("general_rag", prompts.general_rag.text),
      savePrompt("scoring", prompts.scoring.text),
    ]);
    setModalOpen(false);
  };

  const updatePrompt = (type, value) => {
    setPrompts((prev) => ({
      ...prev,
      [type]: { ...prev[type], text: value },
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
        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.general_rag.text}
          onChange={(e) => updatePrompt("general_rag", e.target.value)}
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
        <TextField
          fullWidth
          multiline
          rows={20}
          value={prompts.scoring.text}
          onChange={(e) => updatePrompt("scoring", e.target.value)}
          placeholder="Enter your system prompt here..."
          inputProps={{ maxLength: 10000 }}
          helperText={`${prompts.scoring.text.length}/10000 characters`}
          sx={{ mb: 2 }}
        />
      </Paper>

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
    </Box>
  );
}
