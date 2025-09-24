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
  const [agendas, setAgendas] = useState([]);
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

          const agendasWithDetails = data.map((agenda) => ({
            id: agenda.id_research_agenda,
            title: agenda.agenda_name,
            status: "Active",
            responses: agenda.research_observation_count || 0,
            contextDocuments: agenda.context_document_count || 0,
            dateAdded: new Date(
              agenda.created_at || Date.now()
            ).toLocaleString(),
          }));

          setAgendas(agendasWithDetails);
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
          setAgendas((prevAgendas) =>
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

        <Grid container spacing={3}>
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
            agendas.map((agenda, index) => (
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
            ))
          )}
        </Grid>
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
