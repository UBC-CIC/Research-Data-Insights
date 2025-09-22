import { useState, useEffect, memo, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
import { Typography, Grid, Box, Container } from "@mui/material";
import AgendaCard from "../../components/AgendaCard";
import LoadingSpinner from "../../components/LoadingSpinner";

const MemberHomePage = () => {
  const navigate = useNavigate();
  const [agendas, setAgendas] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAgendas = async () => {
      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}agendas`,
          {
            headers: {
              Authorization: token,
            },
          }
        );

        const agendasData = await response.json();

        // Process agenda data with optimized mapping
        const agendasWithDetails = agendasData.map((agenda) => ({
          id: agenda.id_research_agenda,
          title: agenda.agenda_name,
          status: "Active",
          responses: agenda.research_observation_count || 0,
          contextDocuments: agenda.context_document_count || 0,
          dateAdded: new Date(agenda.created_at || Date.now()).toLocaleString(),
        }));

        setAgendas(agendasWithDetails);
      } catch (error) {
        console.error("Error fetching agendas:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchAgendas();
  }, []);

  // Optimized navigation handlers with useCallback
  const handleMemberViewAgenda = useCallback(
    (id, agendaName) => {
      navigate(`/agenda/${id}/responses`, { state: { agendaName } });
    },
    [navigate]
  );

  const handleDeleteAgenda = useCallback(async (agendaId) => {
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
        setAgendas(agendas.filter((agenda) => agenda.id !== agendaId));
      } else {
        alert("Failed to delete agenda");
      }
    } catch (error) {
      console.error("Error deleting agenda:", error);
      alert("Error deleting agenda");
    }
  }, []);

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
                  role="member"
                  onClick={() =>
                    handleMemberViewAgenda(agenda.id, agenda.title)
                  }
                  onDelete={() => handleDeleteAgenda(agenda.id)}
                />
              </Grid>
            ))
          )}
        </Grid>
      </Container>
    </Box>
  );
};

// Memoize MemberHomePage to prevent unnecessary re-renders
export default memo(MemberHomePage);
