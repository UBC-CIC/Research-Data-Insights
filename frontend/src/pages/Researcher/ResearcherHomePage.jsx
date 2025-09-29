import {
  Typography,
  Grid,
  Box,
  Container,
  Snackbar,
  Alert,
} from "@mui/material";
import AgendaCard from "../../components/AgendaCard";
import { useNavigate } from "react-router-dom";
import { useState, useEffect, memo, useMemo, useCallback } from "react";
import { fetchAuthSession } from "aws-amplify/auth";
import LoadingSpinner from "../../components/LoadingSpinner";
import { useSnackbar } from "../../hooks/useSnackbar";

const ResearcherHomePage = () => {
  const navigate = useNavigate();
  const [ownedAgendas, setOwnedAgendas] = useState([]);
  const [collaboratorAgendas, setCollaboratorAgendas] = useState([]);
  const [loading, setLoading] = useState(true);
  const { snackbar, showSnackbar, hideSnackbar } = useSnackbar();

  useEffect(() => {
    const fetchAgendas = async () => {
      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}agendas`,
          {
            method: "GET",
            headers: {
              Authorization: token,
              "Content-Type": "application/json",
            },
          }
        );

        if (response.ok) {
          const data = await response.json();

          const mapAgendaDetails = (agenda) => ({
            id: agenda.id_research_agenda,
            title: agenda.agenda_name,
            status: "Active",
            responses: agenda.research_observation_count || 0,
            contextDocuments: agenda.context_document_count || 0,
            dateAdded: new Date(
              agenda.created_at || Date.now()
            ).toLocaleString(),
            userRole: agenda.user_role,
            ownerName:
              agenda.owner_first_name && agenda.owner_last_name
                ? `${agenda.owner_first_name} ${agenda.owner_last_name}`
                : null,
            collaborationStarted: agenda.collaboration_started
              ? new Date(agenda.collaboration_started).toLocaleString()
              : null,
          });

          const ownedAgendasWithDetails = data.owned.map(mapAgendaDetails);
          const collaboratorAgendasWithDetails =
            data.collaborator.map(mapAgendaDetails);

          setOwnedAgendas(ownedAgendasWithDetails);
          setCollaboratorAgendas(collaboratorAgendasWithDetails);
        }
      } catch (error) {
        console.error("Error fetching agendas:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchAgendas();
  }, []);

  const handleResearchViewAgenda = useCallback(
    (id, agendaName) => {
      navigate(`/agenda/${id}/collaborators`, { state: { agendaName } });
    },
    [navigate]
  );

  const handleDeleteAgenda = useCallback(
    async (agendaId) => {
      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}agenda/${agendaId}`,
          {
            method: "DELETE",
            headers: {
              Authorization: token,
              "Content-Type": "application/json",
            },
          }
        );

        if (response.ok) {
          setOwnedAgendas((prevAgendas) =>
            prevAgendas.filter((agenda) => agenda.id !== agendaId)
          );
          setCollaboratorAgendas((prevAgendas) =>
            prevAgendas.filter((agenda) => agenda.id !== agendaId)
          );
          showSnackbar("Agenda deleted successfully!", "success");
        } else {
          showSnackbar("Failed to delete agenda", "error");
        }
      } catch (error) {
        console.error("Error deleting agenda:", error);
        showSnackbar("Error deleting agenda", "error");
      }
    },
    [showSnackbar]
  );

  return (
    <Box
      sx={{
        minHeight: "100vh",
        minWidth: "100vw",
        background: "linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)",
      }}
    >
      <Container maxWidth="xl" sx={{ py: 4 }}>
        <Box sx={{ mb: 4 }}>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ fontWeight: 500 }}
          >
            Home - Recent Agendas
          </Typography>
        </Box>

        {loading ? (
          <Box
            sx={{
              width: "100%",
              display: "flex",
              justifyContent: "center",
              py: 8,
            }}
          >
            <LoadingSpinner size="large" message="Loading agendas..." />
          </Box>
        ) : (
          <>
            {/* Owned Agendas Section */}
            {ownedAgendas.length > 0 && (
              <Box sx={{ mb: 6 }}>
                <Box
                  sx={{ mb: 3, display: "flex", alignItems: "center", gap: 2 }}
                >
                  <Typography
                    variant="h5"
                    sx={{
                      fontWeight: 600,
                      color: "text.primary",
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    📋 Owned Agendas
                  </Typography>
                  <Box
                    sx={{
                      bgcolor: "primary.main",
                      color: "white",
                      px: 2,
                      py: 0.5,
                      borderRadius: "16px",
                      fontSize: "0.875rem",
                      fontWeight: 500,
                    }}
                  >
                    {ownedAgendas.length} agenda
                    {ownedAgendas.length !== 1 ? "s" : ""}
                  </Box>
                </Box>
                <Grid container spacing={3}>
                  {ownedAgendas.map((agenda, index) => (
                    <Grid size={{ xs: 12, md: 6, lg: 4 }} key={agenda.id}>
                      <AgendaCard
                        agenda={agenda}
                        index={index}
                        role="researcher"
                        onClick={() =>
                          handleResearchViewAgenda(agenda.id, agenda.title)
                        }
                        onDelete={() => handleDeleteAgenda(agenda.id)}
                      />
                    </Grid>
                  ))}
                </Grid>
              </Box>
            )}

            {/* Collaborator Agendas Section */}
            {collaboratorAgendas.length > 0 && (
              <Box sx={{ mb: 6 }}>
                <Box
                  sx={{ mb: 3, display: "flex", alignItems: "center", gap: 2 }}
                >
                  <Typography
                    variant="h5"
                    sx={{
                      fontWeight: 600,
                      color: "text.primary",
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    🤝 Collaborative Agendas
                  </Typography>
                  <Box
                    sx={{
                      bgcolor: "secondary.main",
                      color: "white",
                      px: 2,
                      py: 0.5,
                      borderRadius: "16px",
                      fontSize: "0.875rem",
                      fontWeight: 500,
                    }}
                  >
                    {collaboratorAgendas.length} collaboration
                    {collaboratorAgendas.length !== 1 ? "s" : ""}
                  </Box>
                </Box>
                <Grid container spacing={3}>
                  {collaboratorAgendas.map((agenda, index) => (
                    <Grid size={{ xs: 12, md: 6, lg: 4 }} key={agenda.id}>
                      <AgendaCard
                        agenda={{
                          ...agenda,
                          subtitle: `Owner: ${agenda.ownerName}`,
                          collaborationBadge: true,
                        }}
                        index={index}
                        role="researcher"
                        onClick={() =>
                          handleResearchViewAgenda(agenda.id, agenda.title)
                        }
                        // Don't show delete option for collaborator agendas
                        showDeleteButton={false}
                      />
                    </Grid>
                  ))}
                </Grid>
              </Box>
            )}

            {/* Empty State */}
            {ownedAgendas.length === 0 && collaboratorAgendas.length === 0 && (
              <Box
                sx={{
                  textAlign: "center",
                  py: 8,
                  px: 4,
                }}
              >
                <Typography
                  variant="h6"
                  color="text.secondary"
                  sx={{ mb: 2, fontWeight: 500 }}
                >
                  No agendas found
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ mb: 4 }}
                >
                  You don't have any research agendas yet. Create your first
                  agenda or get invited to collaborate on one.
                </Typography>
              </Box>
            )}
          </>
        )}
      </Container>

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
};

// Memoize ResearcherHomePage to prevent unnecessary re-renders
export default memo(ResearcherHomePage);
