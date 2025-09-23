import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Paper,
  Button,
  TextField,
  InputAdornment,
  TableContainer,
  Chip,
  Tooltip,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  DialogContentText,
  Snackbar,
  Alert,
} from "@mui/material";
import { Search, Add, Delete } from "@mui/icons-material";
import AddUserModal from "./AddUserModal";
import { PageLoader } from "../../../components/LoadingSpinner";
import { useSnackbar } from "../../../hooks/useSnackbar";

export default function AddUsers() {
  const { agendaId } = useParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [agendaName, setAgendaName] = useState("");
  const [loading, setLoading] = useState(true);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [userToRemove, setUserToRemove] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();

  useEffect(() => {
    fetchCollaborators();
  }, [agendaId]);

  const fetchCollaborators = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/collaborators`,
        {
          headers: {
            Authorization: token,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();

        // Set agenda name from the response
        setAgendaName(data.agenda_name);

        // Format collaborators data
        const formattedUsers = data.collaborators.map((collab) => ({
          id: collab.id_agenda_collaborator,
          fullName: `${collab.first_name} ${collab.last_name}`,
          status: "Authorized",
          email: collab.user_email,
        }));

        setUsers(formattedUsers);
      }
    } catch (error) {
      console.error("Error fetching collaborators:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddUser = async (newUser) => {
    // Refresh the collaborators list after adding
    await fetchCollaborators();
  };

  const handleRemoveUser = (user) => {
    setUserToRemove(user);
    setRemoveDialogOpen(true);
  };

  const confirmRemoveUser = async () => {
    if (!userToRemove) return;

    setIsRemoving(true);
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}/collaborators/${
          userToRemove.id
        }`,
        {
          method: "DELETE",
          headers: {
            Authorization: token,
          },
        }
      );

      if (response.ok) {
        // Refresh the collaborators list after removing
        await fetchCollaborators();
        setRemoveDialogOpen(false);
        setUserToRemove(null);
        showSnackbar(
          `Collaborator "${userToRemove.fullName}" removed successfully!`,
          "success"
        );
      } else {
        const error = await response.text();
        showSnackbar(`Error removing collaborator: ${error}`, "error");
      }
    } catch (error) {
      console.error("Error removing collaborator:", error);
      showSnackbar("Error removing collaborator", "error");
    } finally {
      setIsRemoving(false);
    }
  };

  const cancelRemoveUser = () => {
    setRemoveDialogOpen(false);
    setUserToRemove(null);
  };

  const filteredUsers = users.filter((user) =>
    user.fullName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getStatusColor = (status) => {
    return status === "Authorized" ? "success" : "warning";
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

  if (loading) {
    return <PageLoader message="Loading users..." />;
  }

  return (
    <Box
      sx={{
        p: 3,
      }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 3,
        }}
      >
        <Typography variant="h4" sx={{ fontWeight: 600, color: "#1F2937" }}>
          {agendaName}
        </Typography>
        <Button
          variant="contained"
          startIcon={<Add />}
          sx={{
            backgroundColor: "#8B5CF6",
            borderRadius: 3,
            textTransform: "none",
            px: 3,
            "&:hover": {
              backgroundColor: "#7C3AED",
            },
          }}
          onClick={() => setIsModalOpen(true)}
        >
          Add Collaborator
        </Button>
      </Box>

      <TextField
        fullWidth
        placeholder="Search by Name"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        sx={{ mb: 3 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Search color="action" />
            </InputAdornment>
          ),
        }}
      />

      <Typography variant="h6" sx={{ mb: 2, color: "#6B7280" }}>
        Collaborator Table
      </Typography>

      <TableContainer
        component={Paper}
        sx={{ borderRadius: 2, boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }}
      >
        <Table>
          <TableHead>
            <TableRow sx={{ backgroundColor: "#F9FAFB" }}>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Full Name
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Status
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Email
              </TableCell>
              <TableCell sx={{ fontWeight: 600, color: "#374151" }}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredUsers.map((user) => (
              <TableRow
                key={user.id}
                sx={{ "&:hover": { backgroundColor: "#F9FAFB" } }}
              >
                <TableCell sx={{ color: "#1F2937", maxWidth: "200px" }}>
                  <TruncatedCell
                    text={user.fullName}
                    maxLength={30}
                    sx={{ color: "#1F2937" }}
                  />
                </TableCell>
                <TableCell>
                  <Chip
                    label={user.status}
                    color={getStatusColor(user.status)}
                    size="small"
                    sx={{ borderRadius: 1 }}
                  />
                </TableCell>
                <TableCell sx={{ color: "#6B7280", maxWidth: "250px" }}>
                  <TruncatedCell
                    text={user.email}
                    maxLength={35}
                    sx={{ color: "#6B7280" }}
                  />
                </TableCell>
                <TableCell>
                  <Tooltip title="Remove collaborator">
                    <IconButton
                      onClick={() => handleRemoveUser(user)}
                      size="small"
                      sx={{
                        color: "#EF4444",
                        "&:hover": {
                          backgroundColor: "#FEE2E2",
                        },
                      }}
                    >
                      <Delete fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <AddUserModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAddUser={handleAddUser}
        agendaId={agendaId}
        onSuccess={(message) => showSnackbar(message, "success")}
        onError={(message) => showSnackbar(message, "error")}
      />

      {/* Remove User Confirmation Dialog */}
      <Dialog
        open={removeDialogOpen}
        onClose={cancelRemoveUser}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Remove Collaborator</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Are you sure you want to remove{" "}
            <strong>{userToRemove?.fullName}</strong> ({userToRemove?.email}) as
            a collaborator from this research agenda?
          </DialogContentText>
          <DialogContentText sx={{ mt: 2, color: "#EF4444" }}>
            This action cannot be undone. The user will lose access to this
            research agenda immediately.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={cancelRemoveUser} color="inherit">
            Cancel
          </Button>
          <Button
            onClick={confirmRemoveUser}
            variant="contained"
            disabled={isRemoving}
            sx={{
              backgroundColor: "#EF4444",
              "&:hover": {
                backgroundColor: "#DC2626",
              },
              "&:disabled": {
                backgroundColor: "#D1D5DB",
              },
            }}
          >
            {isRemoving ? "Removing..." : "Remove Collaborator"}
          </Button>
        </DialogActions>
      </Dialog>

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
