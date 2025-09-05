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
} from "@mui/material";
import { Search, Add } from "@mui/icons-material";
import AddUserModal from "./AddUserModal";

export default function AddUsers() {
  const { agendaId } = useParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [agendaName, setAgendaName] = useState("");
  const [loading, setLoading] = useState(true);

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
    return <div>Loading...</div>;
  }

  return (
    <Box>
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
      />
    </Box>
  );
}
