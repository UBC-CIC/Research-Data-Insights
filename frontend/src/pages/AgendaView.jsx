import { useNavigate, useParams, useLocation } from "react-router-dom";
import { Box } from "@mui/material";
import { memo, useMemo, useCallback } from "react";
import MemberSidebar from "./Member/Agenda/MemberSidebar";
import ResearcherSidebar from "./Researcher/Agenda/ResearcherSidebar";
import MemberPromptSettings from "./Member/Agenda/MemberPromptSettings";
import ResearcherPromptSettings from "./Researcher/Agenda/ResearcherPromptSettings";
import AddUsers from "./Researcher/Agenda/AddUsers";
import AISettings from "./Researcher/Agenda/AISettings";
import Responses from "./Member/Agenda/Responses";
import ContextDocuments from "./Member/Agenda/ContextDocuments";
import ChatTab from "./Member/Agenda/ChatTab";

function MemberAgendaView({ tab, role }) {
  const { agendaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const agendaName = location.state?.agendaName || "Agenda";

  // Memoize content rendering to prevent unnecessary component recreations
  const renderContent = useMemo(() => {
    switch (tab) {
      case "Responses":
        return <Responses />;
      case "Context Documents":
        return <ContextDocuments />;
      case "Prompt Settings":
        return role === "member" ? (
          <MemberPromptSettings />
        ) : (
          <ResearcherPromptSettings />
        );
      case "Insights Generator":
        return <ChatTab />;
      case "Collaborators":
        return <AddUsers />;
      case "AI Settings":
        return <AISettings />;
      default:
        return <Responses />;
    }
  }, [tab, role]);

  // Optimize navigation with useCallback to prevent recreation
  const goToActiveTab = useCallback(
    (newTab) => {
      const state = { agendaName };
      switch (newTab) {
        case "Responses":
          navigate(`/agenda/${agendaId}/responses`, { state });
          break;
        case "Context Documents":
          navigate(`/agenda/${agendaId}/context-documents`, { state });
          break;
        case "Prompt Settings":
          navigate(`/agenda/${agendaId}/prompt-settings`, { state });
          break;
        case "Insights Generator":
          navigate(`/agenda/${agendaId}/chat`, { state });
          break;
        case "Collaborators":
          navigate(`/agenda/${agendaId}/collaborators`, { state });
          break;
        case "AI Settings":
          navigate(`/agenda/${agendaId}/ai-settings`, { state });
          break;
        default:
          navigate(`/agenda/${agendaId}/responses`, { state });
          break;
      }
    },
    [navigate, agendaId, agendaName]
  );

  // Memoize sidebar component selection
  const Sidebar = useMemo(() => {
    return role === "member" ? MemberSidebar : ResearcherSidebar;
  }, [role]);

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: "calc(100vh - 64.89px)",
        minWidth: "100vw",
      }}
    >
      <Box sx={{ display: "flex", minHeight: "calc(100vh - 64.89px)" }}>
        <Sidebar
          activeTab={tab}
          onTabChange={goToActiveTab}
          agendaName={agendaName}
        />
        <Box
          component="main"
          sx={{ flexGrow: 1, p: 0, backgroundColor: "#F3F4F6" }}
        >
          {renderContent}
        </Box>
      </Box>
    </Box>
  );
}

// Memoize AgendaView to prevent re-renders when tab or role props haven't changed
export default memo(MemberAgendaView);
