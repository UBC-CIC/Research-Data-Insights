import { useState, useEffect, memo, useMemo, useCallback } from "react";
import { useParams } from "react-router-dom";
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
import ResponseGroups from "./ResponseGroups";
import AddResponseModal from "./AddResponseModal";
import DocumentViewer from "../../../components/DocumentViewer";
import { PageLoader } from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

function Responses() {
  const { agendaId } = useParams();
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [responseGroups, setResponseGroups] = useState([]);
  const [agendaName, setAgendaName] = useState("");
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [currentDocument, setCurrentDocument] = useState(null);
  const [viewerError, setViewerError] = useState(null);
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();

  useEffect(() => {
    const fetchResponseGroups = async () => {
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
        setResponseGroups(agendaData.research_observations || []);
        setAgendaName(agendaData.agenda_name || "");
      } catch (error) {
        console.error("Error fetching response groups:", error);
      } finally {
        setLoading(false);
      }
    };

    if (agendaId) {
      fetchResponseGroups();
    }
  }, [agendaId]);

  // Memoize status color mapping
  const getStatusColor = useCallback((status) => {
    return status === "uploaded" ? "success" : "warning";
  }, []);

  // Utility function to truncate text and show tooltip - optimized with useCallback
  const truncateText = useCallback((text, maxLength = 50) => {
    if (!text) return "";
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + "...";
  }, []);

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

  const handleGroupClick = useCallback(async (group) => {
    setSelectedGroup(group);
  }, []);

  const handleBackClick = useCallback(() => {
    setSelectedGroup(null);
  }, []);

  const handleAddResponseGroup = useCallback(
    async (newGroup) => {
      const groupWithId = {
        id: responseGroups.length + 1,
        ...newGroup,
      };
      setResponseGroups((prev) => [...prev, groupWithId]);
    },
    [responseGroups.length]
  );

  const handleViewDocument = useCallback(
    async (group, event) => {
      event.stopPropagation();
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
            group.document_name
          )}&agenda_id=${agendaId}&document_type=observation`,
          {
            headers: {
              Authorization: token,
            },
          }
        );

        if (response.ok) {
          const data = await response.json();
          setCurrentDocument({ ...group, ...data });
        } else {
          setViewerError("Failed to load document");
        }
      } catch (error) {
        setViewerError("Error loading document");
        console.error("Error viewing document:", error);
      } finally {
        setViewerLoading(false);
      }
    },
    [agendaId]
  );

  const handleDeleteGroup = useCallback(
    async (groupId, event) => {
      event.stopPropagation();
      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${
            import.meta.env.VITE_API_ENDPOINT
          }agenda/${agendaId}/research-observation/${groupId}`,
          {
            method: "DELETE",
            headers: {
              Authorization: token,
            },
          }
        );

        if (response.ok) {
          setResponseGroups((prev) =>
            prev.filter((group) => group.id_research_observations !== groupId)
          );
          showSnackbar("Response group deleted successfully!", "success");
        } else {
          console.error("Failed to delete research observation");
          showSnackbar("Failed to delete response group", "error");
        }
      } catch (error) {
        console.error("Error deleting research observation:", error);
        showSnackbar("Error deleting response group", "error");
      }
    },
    [agendaId]
  );

  if (loading) {
    return <PageLoader message="Loading responses..." />;
  }

  if (selectedGroup) {
    return (
      <ResponseGroups
        agendaName={agendaName}
        group={selectedGroup}
        onBack={handleBackClick}
      />
    );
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
          Add Responses
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Click to upload or drag and drop files
        </Typography>
      </Paper>

      <Typography variant="h6" sx={{ mb: 2, color: "#6B7280" }}>
        Response Group Table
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
                Status
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {responseGroups.map((group) => (
              <TableRow
                key={group.id_research_observations}
                sx={{
                  "&:hover": { backgroundColor: "#F9FAFB" },
                  cursor: "pointer",
                  backgroundColor: "transparent",
                }}
                onClick={() =>
                  group.upload_status != "uploaded"
                    ? ""
                    : handleGroupClick(group)
                }
              >
                <TableCell
                  sx={{
                    color: "#1F2937",
                    fontWeight: 400,
                    maxWidth: "300px",
                  }}
                >
                  <TruncatedCell
                    text={group.document_name}
                    maxLength={50}
                    sx={{ color: "#1F2937", fontWeight: 400 }}
                  />
                </TableCell>
                <TableCell>
                  <Chip
                    label={group.upload_status}
                    color={getStatusColor(group.upload_status)}
                    size="small"
                    sx={{ borderRadius: 1 }}
                  />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <IconButton
                      size="small"
                      color="primary"
                      onClick={(e) => handleViewDocument(group, e)}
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
                      onClick={(e) =>
                        handleDeleteGroup(group.id_research_observations, e)
                      }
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

      <AddResponseModal
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddGroup={handleAddResponseGroup}
        onSuccess={(message) => showSnackbar(message, "success")}
        onError={(message) => showSnackbar(message, "error")}
        existingGroups={responseGroups}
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

// Memoize the Responses component to prevent unnecessary re-renders when props haven't changed
export default memo(Responses);
