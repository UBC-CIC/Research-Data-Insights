import { useState, useRef, useEffect, memo, useMemo, useCallback } from "react";
import {
  Box,
  Typography,
  TextField,
  IconButton,
  Paper,
  FormControlLabel,
  Checkbox,
  FormControl,
  Select,
  MenuItem,
  Divider,
  Drawer,
  Avatar,
  Fab,
  List,
  ListItem,
  ListItemText,
  ListItemButton,
  Button,
  Snackbar,
  Alert,
} from "@mui/material";
import {
  Add,
  Send,
  Settings,
  Close,
  SmartToy,
  Person,
  ContentCopy,
} from "@mui/icons-material";
import { fetchAuthSession } from "aws-amplify/auth";
import { useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import LoadingSpinner from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

function ChatTab() {
  const { agendaId } = useParams();
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();
  const [chatSessions, setChatSessions] = useState([]);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([
    {
      id: 1,
      content:
        "Hello! I'm your AI assistant for research analysis. How can I help you today?",
      sender: "ai",
      timestamp: new Date(),
    },
  ]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isChatSessionsOpen, setIsChatSessionsOpen] = useState(false);
  const [currentSession, setCurrentSession] = useState(1);
  const [selectedModel, setSelectedModel] = useState("Meta Llama 3 70b");
  const [agendaName, setAgendaName] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  const [contextDocuments, setContextDocuments] = useState([]);
  const [responseGroups, setResponseGroups] = useState([]);
  const [selectedDocumentType, setSelectedDocumentType] = useState("context");
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  // Use useRef to track initialization without triggering re-renders
  const isInitialized = useRef(false);

  // Replace your sessionId state and useEffects with:
  const [sessionId, setSessionId] = useState(null);

  useEffect(() => {
    const initializeSessions = async () => {
      if (!agendaId || isInitialized.current) return;

      isInitialized.current = true;
      setIsInitialLoading(true);

      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/sessions`,
          {
            headers: { Authorization: token },
          }
        );

        if (response.ok) {
          const data = await response.json();
          setAgendaName(data.agenda_name);
          const sessions = data.sessions;
          // Sort sessions by updated_at descending (most recent first)
          const sortedSessions = sessions.sort(
            (a, b) =>
              new Date(b.updated_at || b.created_at) -
              new Date(a.updated_at || a.created_at)
          );

          setChatSessions(sortedSessions);

          // Load the most recent session (first in sorted array)
          if (sortedSessions.length > 0) {
            const latestSession = sortedSessions[0];
            setSessionId(latestSession.id_chat_session);
            // Load messages for the latest session
            await loadSession(latestSession.id_chat_session);
          } else {
            // Create new session if none exist
            await createNewSession();
          }
        }
      } catch (error) {
        console.error("Error initializing sessions:", error);
      } finally {
        setIsInitialLoading(false);
      }
    };

    initializeSessions();
  }, [agendaId]);

  const createNewSession = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/sessions`,
        {
          method: "POST",
          headers: {
            Authorization: token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ session_name: "New Chat Session" }),
        }
      );

      if (response.ok) {
        const newSession = await response.json();
        setSessionId(newSession.id_chat_session);
        setChatSessions((prev) => [newSession, ...prev]);
        setMessages([
          {
            id: 1,
            content:
              "Hello! I'm your AI assistant for research analysis. How can I help you today?",
            sender: "ai",
            timestamp: new Date(),
          },
        ]);
        setIsChatSessionsOpen(false);
        showSnackbar("New chat session created successfully!", "success");

        // Scroll to bottom after creating new session
        setTimeout(() => {
          scrollToBottom();
        }, 100); // Small delay to ensure DOM is updated
      } else {
        throw new Error(`Failed to create session: ${response.status}`);
      }
    } catch (error) {
      console.error("Error creating session:", error);
      showSnackbar(
        `Failed to create new chat session: ${error.message}`,
        "error"
      );
    }
  };

  const getSessionSettings = async (sessionId) => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }agenda/${agendaId}/sessions/${sessionId}/model`,
        {
          headers: { Authorization: token },
        }
      );

      if (response.ok) {
        const data = await response.json();
        // Convert model_id back to display name
        const modelName =
          Object.keys(modelMap).find(
            (key) => modelMap[key] === data.model_id
          ) || "Meta Llama 3 70b";

        return {
          modelName,
          selectedContextDocs: data.selected_context_docs || [],
          selectedResearchObs: data.selected_research_obs || [],
        };
      }
    } catch (error) {
      console.error("Error getting session settings:", error);
    }
    return {
      modelName: "Meta Llama 3 70b",
      selectedContextDocs: [],
      selectedResearchObs: [],
    }; // Default fallback
  };

  const setSessionSettings = async (sessionId, settings = {}) => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      // Build request body with provided settings
      const requestBody = {};

      if (settings.modelName) {
        requestBody.model_id = getModelId(settings.modelName);
      }

      if (settings.selectedContextDocs !== undefined) {
        requestBody.selected_context_docs = settings.selectedContextDocs;
      }

      if (settings.selectedResearchObs !== undefined) {
        requestBody.selected_research_obs = settings.selectedResearchObs;
      }

      // Only make the request if we have something to update
      if (Object.keys(requestBody).length === 0) {
        return true;
      }

      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }agenda/${agendaId}/sessions/${sessionId}/model`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: token,
          },
          body: JSON.stringify(requestBody),
        }
      );

      if (response.ok) {
        return true;
      } else {
        console.error("Failed to update session settings");
      }
    } catch (error) {
      console.error("Error setting session settings:", error);
    }
    return false;
  };

  const loadSession = async (sessionId) => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      // Load messages
      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }agenda/${agendaId}/sessions/${sessionId}/messages`,
        {
          headers: { Authorization: token },
        }
      );

      if (response.ok) {
        const sessionMessages = await response.json();
        console.log(sessionMessages);
        setMessages(
          sessionMessages.length > 0
            ? sessionMessages
            : [
                {
                  id: 1,
                  content:
                    "Hello! I'm your AI assistant for research analysis. How can I help you today?",
                  sender: "ai",
                  timestamp: new Date(),
                },
              ]
        );
        setSessionId(sessionId);

        // Load session settings (model only, document selections handled by useEffect)
        const sessionSettings = await getSessionSettings(sessionId);
        setSelectedModel(sessionSettings.modelName);

        setIsChatSessionsOpen(false);

        // Scroll to bottom after loading session messages
        setTimeout(() => {
          scrollToBottom();
        }, 100); // Small delay to ensure DOM is updated
      }
    } catch (error) {
      console.error("Error loading session:", error);
    }
  };

  // Fetch actual documents on component mount
  useEffect(() => {
    const fetchDocuments = async () => {
      if (!agendaId) return;

      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}`,
          {
            headers: {
              Authorization: token,
            },
          }
        );

        const agendaData = await response.json();

        // Set context documents
        const contextDocs =
          agendaData.context_documents?.map((doc) => ({
            id: doc.id_context_doc,
            name: doc.document_name,
            description: doc.description,
            checked: true, // Default to checked
          })) || [];

        // Set response groups (research observations)
        const responseObs =
          agendaData.research_observations?.map((obs) => ({
            id: obs.id_research_observations,
            name: obs.document_name,
            checked: true, // Default to checked
          })) || [];

        setContextDocuments(contextDocs);
        setResponseGroups(responseObs);
      } catch (error) {
        console.error("Error fetching documents:", error);
      }
    };

    if (agendaId) {
      fetchDocuments();
    }
  }, [agendaId]);

  // Apply saved document selections when session and documents are loaded
  useEffect(() => {
    const applySavedDocumentSelections = async () => {
      if (
        !sessionId ||
        (contextDocuments.length === 0 && responseGroups.length === 0)
      ) {
        return;
      }

      try {
        const sessionSettings = await getSessionSettings(sessionId);

        // Apply context document selections (always apply, even if array is empty)
        if (contextDocuments.length > 0) {
          setContextDocuments((prev) =>
            prev.map((doc) => ({
              ...doc,
              checked: sessionSettings.selectedContextDocs.includes(doc.id),
            }))
          );
        }

        // Apply research observation selections (always apply, even if array is empty)
        if (responseGroups.length > 0) {
          setResponseGroups((prev) =>
            prev.map((obs) => ({
              ...obs,
              checked: sessionSettings.selectedResearchObs.includes(obs.id),
            }))
          );
        }
      } catch (error) {
        console.error("Error applying saved document selections:", error);
      }
    };

    applySavedDocumentSelections();
  }, [sessionId, contextDocuments.length, responseGroups.length]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Add these state variables after your existing useState declarations:
  const [settingsChanged, setSettingsChanged] = useState(false);

  // Add save settings function:
  const saveSettings = async () => {
    if (!sessionId) {
      setSettingsChanged(false);
      setIsSettingsOpen(false);
      return;
    }

    try {
      // Get selected document IDs
      const selectedContextDocs = contextDocuments
        .filter((doc) => doc.checked)
        .map((doc) => doc.id);

      const selectedResearchObs = responseGroups
        .filter((obs) => obs.checked)
        .map((obs) => obs.id);

      // Save document selections to the session
      await setSessionSettings(sessionId, {
        selectedContextDocs,
        selectedResearchObs,
      });

      setSettingsChanged(false);
      setIsSettingsOpen(false);
      showSnackbar("Settings saved successfully!", "success");
    } catch (error) {
      console.error("Error saving settings:", error);
      showSnackbar("Failed to save settings", "error");
    }
  };

  // Optimized document checkbox handlers with useCallback
  const handleDocumentChange = useCallback((docId, checked, type) => {
    if (type === "context") {
      setContextDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, checked } : d))
      );
    } else {
      setResponseGroups((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, checked } : d))
      );
    }
    setSettingsChanged(true);
  }, []);

  // Update model selection handler with useCallback optimization
  const handleModelChange = useCallback(
    async (newModel) => {
      setSelectedModel(newModel);
      setSettingsChanged(true);

      // Save the model to the current session if we have one
      if (sessionId) {
        await setSessionSettings(sessionId, { modelName: newModel });
      }
    },
    [sessionId]
  );

  // Memoize the model mapping to avoid recreating the object on every render
  const modelMap = useMemo(
    () => ({
      "Meta Llama 3 70b": "meta.llama3-70b-instruct-v1:0",
      "Meta Llama 3 8b": "meta.llama3-8b-instruct-v1:0",
      "Mistral Large 2402": "mistral.mistral-large-2402-v1:0",
      "Amazon Titan Express V1": "amazon.titan-text-express-v1",
    }),
    []
  );

  const getModelId = useCallback(
    (modelName) => {
      return modelMap[modelName] || "meta.llama3-70b-instruct-v1:0";
    },
    [modelMap]
  );

  const handleSendMessage = useCallback(async () => {
    if (!message.trim()) return;

    console.log("handleSendMessage - Current sessionId:", sessionId);
    console.log("handleSendMessage - Current agendaId:", agendaId);

    if (!sessionId) {
      console.error("No sessionId available for text generation");
      showSnackbar(
        "No active session found. Please create a new session.",
        "error"
      );
      return;
    }

    const currentMessage = message;

    const userMessage = {
      id: messages.length + 1,
      content: message,
      sender: "user",
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setMessage("");
    setIsTyping(true);

    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      // Get selected document IDs - optimized filtering (kept for logging/debugging)
      const selectedDocs =
        selectedDocumentType === "context"
          ? contextDocuments.filter((d) => d.checked).map((d) => d.id)
          : responseGroups.filter((d) => d.checked).map((d) => d.id);

      console.log(
        "Frontend selected docs (not used by backend):",
        selectedDocs
      );
      console.log("Document type:", selectedDocumentType);

      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }agenda/${agendaId}/text_generation?session_id=${sessionId}`,
        {
          method: "POST",
          headers: {
            Authorization: token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message_content: currentMessage,
            // Note: selected_documents not sent - backend uses session-saved selections
          }),
        }
      );

      if (response.status === 429) {
        // Handle daily message limit exceeded
        const aiMessage = {
          id: messages.length + 2,
          content:
            "You've reached your daily message limit. Contact your Admin to increase limits.",
          sender: "ai",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, aiMessage]);
        showSnackbar(
          "Daily message limit reached. Contact your admin to increase limits.",
          "warning"
        );
        return;
      }

      if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`);
      }

      const result = await response.json();

      console.log("Backend response:", result);

      const aiMessage = {
        id: messages.length + 2,
        content:
          result.response ||
          result.llm_output ||
          "I couldn't process your request.",
        sender: "ai",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, aiMessage]);

      // Update session name if it was generated
      if (result.session_name) {
        setChatSessions((prev) =>
          prev.map((s) =>
            s.id_chat_session === sessionId
              ? { ...s, session_name: result.session_name }
              : s
          )
        );
      }
    } catch (error) {
      console.error("RAG query failed:", error);
      const errorMessage = {
        id: messages.length + 2,
        content:
          "Sorry, I encountered an error processing your request. Please try again.",
        sender: "ai",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
      showSnackbar(`Failed to send message: ${error.message}`, "error");
    } finally {
      setIsTyping(false);
    }
  }, [
    message,
    messages.length,
    selectedDocumentType,
    contextDocuments,
    responseGroups,
    sessionId,
    agendaId,
    selectedModel,
    getModelId,
  ]);

  const handleKeyPress = useCallback(
    (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSendMessage();
      }
    },
    [handleSendMessage]
  );

  // Memoize date formatting options to avoid recreation
  const dateFormatOptions = useMemo(
    () => ({
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    []
  );

  const formatTime = useCallback(
    (date) => {
      // Handle both Date objects and ISO string timestamps
      const dateObj = typeof date === "string" ? new Date(date) : date;

      // Check if the date is valid
      if (isNaN(dateObj.getTime())) {
        return "Invalid date";
      }

      return dateObj.toLocaleString([], dateFormatOptions);
    },
    [dateFormatOptions]
  );

  // Memoize current document list to avoid filtering on every render
  const currentDocumentList = useMemo(() => {
    return selectedDocumentType === "context"
      ? contextDocuments
      : responseGroups;
  }, [selectedDocumentType, contextDocuments, responseGroups]);

  const handleCopyMessage = useCallback(async (content) => {
    try {
      await navigator.clipboard.writeText(content);
      // You could add a toast notification here if desired
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  }, []);

  // Show loading screen during initial setup
  if (isInitialLoading) {
    return (
      <LoadingSpinner size="large" message="Initializing chat..." fullScreen />
    );
  }

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 64.89px)",
        position: "relative",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          p: 2,
          borderBottom: "1px solid #E5E7EB",
          backgroundColor: "white",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          position: "relative",
          "&::before": {
            content: '""',
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: "1px",
            background:
              "linear-gradient(90deg, transparent, rgba(102, 126, 234, 0.3), transparent)",
          },
        }}
      >
        <Box>
          <Box
            sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 0.5 }}
          >
            <Typography variant="h5" sx={{ fontWeight: 600, color: "#1F2937" }}>
              {agendaName} Assistant
            </Typography>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                px: 1.5,
                py: 0.5,
                borderRadius: 2,
                background:
                  "linear-gradient(135deg, rgba(102, 126, 234, 0.1), rgba(118, 75, 162, 0.1))",
                border: "1px solid rgba(102, 126, 234, 0.2)",
              }}
            >
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "linear-gradient(45deg, #00ff88, #00ccff)",
                  animation: "ai-indicator 2s ease-in-out infinite",
                  boxShadow: "0 0 4px rgba(0, 255, 136, 0.5)",
                }}
              />
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 600,
                  color: "transparent",
                  background: "linear-gradient(135deg, #667eea, #764ba2)",
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  fontSize: "0.7rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                }}
              >
                AI Online
              </Typography>
            </Box>
          </Box>
          <Typography variant="body2" color="text.secondary">
            AI-powered research analysis and insights
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 3 }}>
          <IconButton
            onClick={() => setIsChatSessionsOpen(true)}
            sx={{
              backgroundColor: "#F3F4F6",
              "&:hover": { backgroundColor: "#E5E7EB" },
            }}
          >
            <Add />
          </IconButton>

          <IconButton
            onClick={() => setIsSettingsOpen(true)}
            sx={{
              backgroundColor: "#F3F4F6",
              "&:hover": { backgroundColor: "#E5E7EB" },
            }}
          >
            <Settings />
          </IconButton>
        </Box>
      </Box>

      {/* Messages Area */}
      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          p: 2,
          backgroundColor: "#FAFAFA",
          backgroundImage: `
            radial-gradient(circle at 25% 25%, rgba(102, 126, 234, 0.02) 0%, transparent 50%),
            radial-gradient(circle at 75% 75%, rgba(118, 75, 162, 0.02) 0%, transparent 50%),
            linear-gradient(0deg, transparent 24%, rgba(102, 126, 234, 0.01) 25%, rgba(102, 126, 234, 0.01) 26%, transparent 27%, transparent 74%, rgba(102, 126, 234, 0.01) 75%, rgba(102, 126, 234, 0.01) 76%, transparent 77%, transparent),
            linear-gradient(90deg, transparent 24%, rgba(102, 126, 234, 0.01) 25%, rgba(102, 126, 234, 0.01) 26%, transparent 27%, transparent 74%, rgba(102, 126, 234, 0.01) 75%, rgba(102, 126, 234, 0.01) 76%, transparent 77%, transparent)
          `,
          backgroundSize: "40px 40px, 60px 60px, 20px 20px, 20px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 3,
          "&::-webkit-scrollbar": {
            width: 8,
          },
          "&::-webkit-scrollbar-track": {
            backgroundColor: "#f1f1f1",
            borderRadius: 4,
          },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: "#c1c1c1",
            borderRadius: 4,
            "&:hover": {
              backgroundColor: "#a1a1a1",
            },
          },
        }}
      >
        {messages.map((msg) => (
          <Box
            key={msg.id}
            sx={{
              display: "flex",
              gap: 2,
              alignItems: "flex-start",
              maxWidth: "80%",
              alignSelf: msg.sender === "user" ? "flex-end" : "flex-start",
            }}
          >
            {msg.sender === "ai" && (
              <Box sx={{ position: "relative" }}>
                <Avatar
                  sx={{
                    background:
                      "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                    width: 36,
                    height: 36,
                    position: "relative",
                    "&::before": {
                      content: '""',
                      position: "absolute",
                      inset: -2,
                      borderRadius: "50%",
                      padding: 2,
                      background:
                        "linear-gradient(135deg, #667eea, #764ba2, #f093fb)",
                      WebkitMask:
                        "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                      WebkitMaskComposite: "xor",
                      maskComposite: "exclude",
                      animation: "ai-pulse 2s ease-in-out infinite alternate",
                    },
                  }}
                >
                  <SmartToy sx={{ fontSize: 20, color: "white" }} />
                </Avatar>
                {/* AI thinking indicator dots */}
                <Box
                  sx={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "linear-gradient(45deg, #00ff88, #00ccff)",
                    animation: "ai-indicator 1.5s ease-in-out infinite",
                    boxShadow: "0 0 6px rgba(0, 255, 136, 0.5)",
                  }}
                />
              </Box>
            )}
            <Paper
              elevation={msg.sender === "user" ? 2 : 0}
              className={msg.sender === "ai" ? "ai-message" : ""}
              sx={{
                p: 2.5,
                backgroundColor:
                  msg.sender === "user"
                    ? "#8B5CF6"
                    : msg.sender === "ai"
                    ? "rgba(255, 255, 255, 0.95)"
                    : "white",
                color: msg.sender === "user" ? "white" : "#1F2937",
                border:
                  msg.sender === "ai"
                    ? "1px solid transparent"
                    : msg.sender === "user"
                    ? "none"
                    : "1px solid #E5E7EB",
                borderRadius: 2,
                maxWidth: "100%",
                wordBreak: "break-word",
                position: "relative",
                background:
                  msg.sender === "ai"
                    ? "linear-gradient(white, white) padding-box, linear-gradient(135deg, rgba(102, 126, 234, 0.3), rgba(118, 75, 162, 0.3)) border-box"
                    : msg.sender === "user"
                    ? "#8B5CF6"
                    : "white",
                boxShadow:
                  msg.sender === "user"
                    ? "0 4px 12px rgba(139, 92, 246, 0.15)"
                    : msg.sender === "ai"
                    ? "0 8px 32px rgba(102, 126, 234, 0.12), 0 2px 8px rgba(0, 0, 0, 0.04)"
                    : "0 2px 8px rgba(0, 0, 0, 0.04)",
                "&::before":
                  msg.sender === "ai"
                    ? {
                        content: '""',
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        height: "2px",
                        background:
                          "linear-gradient(90deg, transparent, rgba(102, 126, 234, 0.5), transparent)",
                        borderRadius: "2px 2px 0 0",
                      }
                    : {},
                animation:
                  msg.sender === "ai"
                    ? "ai-message-glow 3s ease-in-out infinite alternate"
                    : "none",
              }}
            >
              <Box sx={{ mb: 1, "& > *:last-child": { mb: 0 } }}>
                {msg.sender === "ai" && (
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      mb: 1,
                      opacity: 0.8,
                    }}
                  >
                    <Box
                      sx={{
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        color: "transparent",
                        background: "linear-gradient(135deg, #667eea, #764ba2)",
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                        letterSpacing: "0.5px",
                        textTransform: "uppercase",
                      }}
                    >
                      AI Research Assistant
                    </Box>
                    <Box
                      sx={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "linear-gradient(45deg, #00ff88, #00ccff)",
                        animation: "ai-indicator 2s ease-in-out infinite",
                        boxShadow: "0 0 6px rgba(0, 255, 136, 0.5)",
                      }}
                    />
                  </Box>
                )}
                {msg.sender === "ai" ? (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeRaw]}
                    components={{
                      // Style headings
                      h1: ({ children }) => (
                        <Typography
                          variant="h6"
                          sx={{ fontWeight: 600, mb: 1, color: "#1F2937" }}
                        >
                          {children}
                        </Typography>
                      ),
                      h2: ({ children }) => (
                        <Typography
                          variant="subtitle1"
                          sx={{ fontWeight: 600, mb: 1, color: "#1F2937" }}
                        >
                          {children}
                        </Typography>
                      ),
                      h3: ({ children }) => (
                        <Typography
                          variant="subtitle2"
                          sx={{ fontWeight: 600, mb: 0.5, color: "#1F2937" }}
                        >
                          {children}
                        </Typography>
                      ),
                      // Style paragraphs
                      p: ({ children, ...props }) => (
                        <Typography
                          variant="body1"
                          sx={{
                            mb: 1,
                            lineHeight: 1.6,
                            color: "#1F2937",
                            "&:last-child": { mb: 0 }, // Remove margin from last paragraph
                            position: "relative",
                            "&::selection": {
                              background:
                                "linear-gradient(135deg, rgba(102, 126, 234, 0.2), rgba(118, 75, 162, 0.2))",
                            },
                          }}
                          {...props}
                        >
                          {children}
                        </Typography>
                      ),
                      // Style lists
                      ul: ({ children }) => (
                        <Box
                          component="ul"
                          sx={{
                            mb: 1,
                            pl: 2,
                            m: 0,
                            "&:last-child": { mb: 0 },
                          }}
                        >
                          {children}
                        </Box>
                      ),
                      ol: ({ children }) => (
                        <Box
                          component="ol"
                          sx={{
                            mb: 1,
                            pl: 2,
                            m: 0,
                            "&:last-child": { mb: 0 },
                          }}
                        >
                          {children}
                        </Box>
                      ),
                      li: ({ children }) => (
                        <Typography
                          component="li"
                          variant="body1"
                          sx={{
                            mb: 0.25,
                            color: "#1F2937",
                            lineHeight: 1.5,
                          }}
                        >
                          {children}
                        </Typography>
                      ),
                      // Style code
                      code: ({ inline, children }) =>
                        inline ? (
                          <Box
                            component="code"
                            sx={{
                              backgroundColor: "#F3F4F6",
                              color: "#374151",
                              px: 0.5,
                              py: 0.25,
                              borderRadius: 0.5,
                              fontSize: "0.875em",
                              fontFamily: "monospace",
                            }}
                          >
                            {children}
                          </Box>
                        ) : (
                          <Paper
                            component="pre"
                            sx={{
                              backgroundColor: "#F9FAFB",
                              border: "1px solid #E5E7EB",
                              p: 1.5,
                              mb: 1,
                              overflow: "auto",
                              borderRadius: 1,
                              "&:last-child": { mb: 0 },
                            }}
                          >
                            <Box
                              component="code"
                              sx={{
                                fontSize: "0.875em",
                                fontFamily: "monospace",
                                color: "#374151",
                                whiteSpace: "pre-wrap",
                                wordBreak: "break-word",
                              }}
                            >
                              {children}
                            </Box>
                          </Paper>
                        ),
                      // Style blockquotes
                      blockquote: ({ children }) => (
                        <Paper
                          sx={{
                            borderLeft: "4px solid #8B5CF6",
                            backgroundColor: "#F9FAFB",
                            p: 1.5,
                            mb: 1,
                            fontStyle: "italic",
                            "&:last-child": { mb: 0 },
                          }}
                        >
                          {children}
                        </Paper>
                      ),
                      // Style tables
                      table: ({ children }) => (
                        <Box
                          component="table"
                          sx={{
                            width: "100%",
                            borderCollapse: "collapse",
                            mb: 1,
                            border: "1px solid #E5E7EB",
                            "&:last-child": { mb: 0 },
                          }}
                        >
                          {children}
                        </Box>
                      ),
                      th: ({ children }) => (
                        <Box
                          component="th"
                          sx={{
                            border: "1px solid #E5E7EB",
                            backgroundColor: "#F9FAFB",
                            p: 1,
                            textAlign: "left",
                            fontWeight: 600,
                          }}
                        >
                          {children}
                        </Box>
                      ),
                      td: ({ children }) => (
                        <Box
                          component="td"
                          sx={{
                            border: "1px solid #E5E7EB",
                            p: 1,
                          }}
                        >
                          {children}
                        </Box>
                      ),
                      // Style strong/bold text
                      strong: ({ children }) => (
                        <Box
                          component="strong"
                          sx={{ fontWeight: 600, color: "#1F2937" }}
                        >
                          {children}
                        </Box>
                      ),
                      // Style emphasis/italic text
                      em: ({ children }) => (
                        <Box component="em" sx={{ fontStyle: "italic" }}>
                          {children}
                        </Box>
                      ),
                      // Style links
                      a: ({ children, href }) => (
                        <Box
                          component="a"
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          sx={{
                            color: "#8B5CF6",
                            textDecoration: "underline",
                            "&:hover": {
                              color: "#7C3AED",
                              textDecoration: "none",
                            },
                          }}
                        >
                          {children}
                        </Box>
                      ),
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                ) : (
                  <Typography
                    variant="body1"
                    sx={{ whiteSpace: "pre-line", color: "white" }}
                  >
                    {msg.content}
                  </Typography>
                )}
              </Box>

              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    opacity: 0.7,
                    fontSize: "0.75rem",
                    color: msg.sender === "user" ? "white" : "#6B7280",
                  }}
                >
                  {formatTime(msg.timestamp)}
                </Typography>
                <IconButton
                  size="small"
                  onClick={() => handleCopyMessage(msg.content)}
                  sx={{
                    padding: "2px",
                    opacity: 0.5,
                    "&:hover": {
                      opacity: 1,
                      backgroundColor:
                        msg.sender === "user"
                          ? "rgba(255,255,255,0.1)"
                          : "rgba(0,0,0,0.04)",
                    },
                  }}
                >
                  <ContentCopy
                    sx={{
                      fontSize: "16px",
                      color: msg.sender === "user" ? "white" : "#6B7280",
                    }}
                  />
                </IconButton>
              </Box>
            </Paper>
            {msg.sender === "user" && (
              <Avatar
                sx={{ backgroundColor: "#6B7280", width: 32, height: 32 }}
              >
                <Person sx={{ fontSize: 18 }} />
              </Avatar>
            )}
          </Box>
        ))}

        {isTyping && (
          <Box
            sx={{
              display: "flex",
              gap: 2,
              alignItems: "flex-start",
              maxWidth: "80%",
              alignSelf: "flex-start",
            }}
          >
            <Avatar sx={{ backgroundColor: "#8B5CF6", width: 32, height: 32 }}>
              <SmartToy sx={{ fontSize: 18 }} />
            </Avatar>
            <Paper
              elevation={1}
              sx={{
                p: 2.5,
                backgroundColor: "white",
                border: "1px solid #E5E7EB",
                borderRadius: 2,
                maxWidth: "100%",
                boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
              }}
            >
              <LoadingSpinner
                size="small"
                message="AI is thinking..."
                showMessage={true}
              />
            </Paper>
          </Box>
        )}
        <div ref={messagesEndRef} />
      </Box>

      {/* Input Area */}
      <Box
        sx={{
          p: 3,
          backgroundColor: "white",
          borderTop: "1px solid #E5E7EB",
          display: "flex",
          gap: 2,
          alignItems: "flex-end",
        }}
      >
        <TextField
          fullWidth
          multiline
          maxRows={4}
          placeholder="Type your message here..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyPress={handleKeyPress}
          inputProps={{ maxLength: 2000 }}
          helperText={`${message.length}/2000 characters`}
          sx={{
            "& .MuiOutlinedInput-root": {
              borderRadius: 3,
              backgroundColor: "#F9FAFB",
            },
          }}
        />
        <Fab
          size="medium"
          onClick={handleSendMessage}
          disabled={!message.trim()}
          sx={{
            backgroundColor: "#8B5CF6",
            color: "white",
            "&:hover": {
              backgroundColor: "#7C3AED",
            },
            "&:disabled": {
              backgroundColor: "#D1D5DB",
            },
          }}
        >
          <Send />
        </Fab>
      </Box>

      {/* Settings Drawer */}
      <Drawer
        anchor="right"
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        sx={{ "& .MuiDrawer-paper": { width: 350, p: 0 } }}
      >
        <Box sx={{ p: 3, height: "100%", overflow: "auto" }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Typography variant="h6" sx={{ fontWeight: 600 }}>
              Chat Settings
            </Typography>
            <IconButton onClick={() => setIsSettingsOpen(false)} size="small">
              <Close />
            </IconButton>
          </Box>
          <Divider sx={{ my: 1 }} />

          <Typography
            variant="subtitle2"
            sx={{ mb: 2, color: "#374151", fontWeight: 600 }}
          >
            AI Model
          </Typography>
          <FormControl fullWidth sx={{ mb: 3 }}>
            <Select
              value={selectedModel}
              onChange={(e) => handleModelChange(e.target.value)}
              size="small"
            >
              <MenuItem value="Meta Llama 3 70b">Meta Llama 3 70b</MenuItem>
              <MenuItem value="Meta Llama 3 8b">Meta Llama 3 8b</MenuItem>
              <MenuItem value="Mistral Large 2402">Mistral Large 2402</MenuItem>
              <MenuItem value="Amazon Titan Express V1">
                Amazon Titan Express V1
              </MenuItem>
            </Select>
          </FormControl>

          <Divider sx={{ my: 2 }} />

          <Typography
            variant="subtitle2"
            sx={{ mb: 2, color: "#374151", fontWeight: 600 }}
          >
            Document Source
          </Typography>
          <FormControl fullWidth sx={{ mb: 2 }}>
            <Select
              value={selectedDocumentType}
              onChange={(e) => setSelectedDocumentType(e.target.value)}
              size="small"
            >
              <MenuItem value="context">Context Documents</MenuItem>
              <MenuItem value="observations">Research Observations</MenuItem>
            </Select>
          </FormControl>

          <Box sx={{ mb: 3 }}>
            {currentDocumentList.map((doc) => (
              <FormControlLabel
                key={doc.id}
                control={
                  <Checkbox
                    checked={doc.checked}
                    onChange={(e) =>
                      handleDocumentChange(
                        doc.id,
                        e.target.checked,
                        selectedDocumentType
                      )
                    }
                    size="small"
                    sx={{
                      color: "#8B5CF6",
                      "&.Mui-checked": { color: "#8B5CF6" },
                    }}
                  />
                }
                label={<Typography variant="body2">{doc.name}</Typography>}
                sx={{ display: "block", mb: 1, ml: 0 }}
              />
            ))}
          </Box>

          {/* Save Button */}
          <Button
            fullWidth
            variant="contained"
            onClick={saveSettings}
            disabled={!settingsChanged}
            sx={{
              backgroundColor: "#8B5CF6",
              "&:hover": { backgroundColor: "#7C3AED" },
              "&:disabled": { backgroundColor: "#D1D5DB" },
              mt: 2,
            }}
          >
            Save Settings
          </Button>
        </Box>
      </Drawer>

      {/* Chat Sessions Drawer */}
      <Drawer
        anchor="right"
        open={isChatSessionsOpen}
        onClose={() => setIsChatSessionsOpen(false)}
        sx={{ "& .MuiDrawer-paper": { width: 350, p: 0 } }}
      >
        <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              p: 2,
            }}
          >
            <Typography variant="h6">Chat Sessions</Typography>
            <IconButton onClick={() => setIsChatSessionsOpen(false)}>
              <Close />
            </IconButton>
          </Box>
          <Divider />

          <Box sx={{ p: 2 }}>
            <Button
              fullWidth
              variant="outlined"
              onClick={createNewSession}
              startIcon={<Add />}
              sx={{ mb: 2 }}
            >
              New Session
            </Button>
          </Box>

          <List sx={{ flex: 1, overflow: "auto" }}>
            {chatSessions.map((session) => (
              <ListItem key={session.id_chat_session} disablePadding>
                <ListItemButton
                  onClick={() => loadSession(session.id_chat_session)}
                  selected={sessionId === session.id_chat_session}
                >
                  <ListItemText
                    primary={session.session_name}
                    secondary={formatTime(new Date(session.created_at))}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Box>
      </Drawer>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={hideSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          onClose={hideSnackbar}
          severity={snackbar.severity}
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

// Memoize the heavy ChatTab component to prevent unnecessary re-renders
export default memo(ChatTab);
