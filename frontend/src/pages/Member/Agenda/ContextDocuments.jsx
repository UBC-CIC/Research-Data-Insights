"use client";

import { useState, useEffect, memo } from "react";
import { useParams } from "react-router-dom"; // or however you get agenda_id
import { fetchAuthSession } from "aws-amplify/auth";
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  IconButton,
  Tooltip,
  Snackbar,
  Alert,
} from "@mui/material";
import { Upload, Delete, Visibility } from "@mui/icons-material";
import AddContextDocumentModal from "./AddContextDocumentModal";
import DocumentViewer from "../../../components/DocumentViewer";
import { PageLoader } from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

function ContextDocuments() {
  const { agendaId } = useParams(); // Get agenda ID from URL
  const [documents, setDocuments] = useState([]);
  const [agendaName, setAgendaName] = useState("");
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();
  const [viewerLoading, setViewerLoading] = useState(false);
  const [currentDocument, setCurrentDocument] = useState(null);
  const [viewerError, setViewerError] = useState(null);

  useEffect(() => {
    const fetchContextDocuments = async () => {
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
        setDocuments(agendaData.context_documents || []);
        setAgendaName(agendaData.agenda_name || "");
      } catch (error) {
        console.error("Error fetching context documents:", error);
      } finally {
        setLoading(false);
      }
    };

    if (agendaId) {
      fetchContextDocuments();
    }
  }, [agendaId]);

  const getStatusColor = (status) => {
    return status === "uploaded" ? "success" : "warning";
  };

  // Utility function to truncate text and show tooltip
  const truncateText = (text, maxLength = 50) => {
    if (!text) return "";
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + "...";
  };

  const TruncatedCell = ({ text, maxLength = 50, sx = {} }) => {
    const truncated = truncateText(text, maxLength);
    const needsTooltip = text && text.length > maxLength;

    if (needsTooltip) {
      return (
        <Tooltip title={text} arrow placement="top">
          <span style={{ cursor: "help", ...sx }}>{truncated}</span>
        </Tooltip>
      );
    }

    return <span style={sx}>{truncated}</span>;
  };

  const handleDeleteDocument = async (docId) => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }agenda/${agendaId}/context-document/${docId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: token,
          },
        }
      );

      if (response.ok) {
        setDocuments((prev) =>
          prev.filter((doc) => doc.id_context_doc !== docId)
        );
        showSnackbar("Context document deleted successfully!", "success");
      } else {
        console.error("Failed to delete context document");
        showSnackbar("Failed to delete context document", "error");
      }
    } catch (error) {
      console.error("Failed to delete context document");
      showSnackbar("Error deleting context document", "error");
    }
  };

  const handleViewDocument = async (doc) => {
    setViewerLoading(true);
    setViewerError(null);
    setViewerOpen(true);

    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${
          import.meta.env.VITE_API_ENDPOINT
        }view-document?file_name=${encodeURIComponent(
          doc.document_name
        )}&agenda_id=${agendaId}&document_type=context`,
        {
          headers: {
            Authorization: token,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setCurrentDocument({ ...doc, ...data });
      } else {
        setViewerError("Failed to load document");
      }
    } catch (error) {
      setViewerError("Error loading document");
      console.error("Error viewing document:", error);
    } finally {
      setViewerLoading(false);
    }
  };

  const handleAddDocument = (newDoc) => {
    const docWithId = {
      id: documents.length + 1,
      ...newDoc,
    };
    setDocuments((prev) => [...prev, docWithId]);
  };

  if (loading) {
    return <PageLoader message="Loading context documents..." />;
  }

  return (
    <Box sx={{ p: 3 }}>
      <Typography
        variant="h4"
        sx={{ fontWeight: 600, color: "#1F2937", mb: 3 }}
      >
        {agendaName}
      </Typography>

      {/* Upload Area */}
      <Paper
        sx={{
          p: 4,
          mb: 3,
          borderRadius: 2,
          backgroundColor: "rgba(139, 92, 246, 0.1)",
          border: "2px dashed rgba(139, 92, 246, 0.3)",
          textAlign: "center",
          cursor: "pointer",
          "&:hover": {
            backgroundColor: "rgba(139, 92, 246, 0.15)",
          },
        }}
        onClick={() => setIsAddModalOpen(true)}
      >
        <Upload sx={{ fontSize: 48, color: "#8B5CF6", mb: 2 }} />
        <Typography variant="h6" sx={{ mb: 1, color: "#8B5CF6" }}>
          Add Context Documents
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Click to upload or drag and drop files
        </Typography>
      </Paper>

      <Typography variant="h6" sx={{ mb: 2, color: "#6B7280" }}>
        Context Documents Table
      </Typography>

      <TableContainer
        component={Paper}
        sx={{ borderRadius: 2, boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }}
      >
        <Table>
          <TableHead>
            <TableRow sx={{ backgroundColor: "#F9FAFB" }}>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                File Name
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Description
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Status
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {documents.map((doc) => (
              <TableRow
                key={doc.id_context_doc}
                sx={{
                  "&:hover": { backgroundColor: "#F9FAFB" },
                  backgroundColor: "transparent",
                }}
              >
                <TableCell
                  sx={{
                    color: "#1F2937",
                    fontWeight: 400,
                    maxWidth: "200px",
                  }}
                >
                  <TruncatedCell
                    text={doc.document_name}
                    maxLength={40}
                    sx={{ color: "#1F2937", fontWeight: 400 }}
                  />
                </TableCell>
                <TableCell sx={{ color: "#6B7280", maxWidth: "300px" }}>
                  <TruncatedCell
                    text={doc.description}
                    maxLength={60}
                    sx={{ color: "#6B7280" }}
                  />
                </TableCell>
                <TableCell>
                  <Chip
                    label={doc.upload_status}
                    color={getStatusColor(doc.upload_status)}
                    size="small"
                    sx={{ borderRadius: 1 }}
                  />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <IconButton
                      size="small"
                      color="primary"
                      onClick={() => handleViewDocument(doc)}
                      sx={{
                        "&:hover": {
                          backgroundColor: "rgba(25, 118, 210, 0.1)",
                        },
                      }}
                    >
                      <Visibility />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => handleDeleteDocument(doc.id_context_doc)}
                      sx={{
                        "&:hover": {
                          backgroundColor: "rgba(244, 67, 54, 0.1)",
                        },
                      }}
                    >
                      <Delete />
                    </IconButton>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <AddContextDocumentModal
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddDocument={handleAddDocument}
        onSuccess={(message) => showSnackbar(message, "success")}
        onError={(message) => showSnackbar(message, "error")}
        existingDocuments={documents}
      />

      <DocumentViewer
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        documentData={currentDocument}
        loading={viewerLoading}
        error={viewerError}
      />

      {/* Snackbar for notifications */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={hideSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        sx={{
          position: "fixed",
          zIndex: 99999,
        }}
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

// Memoize ContextDocuments to prevent unnecessary re-renders
export default memo(ContextDocuments);
