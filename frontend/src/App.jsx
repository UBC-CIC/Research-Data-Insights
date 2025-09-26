import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
} from "react-router-dom";
// Amplify imports
import { Amplify } from "aws-amplify";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { AuthService } from "./functions/authService";
import { ThemeProvider, createTheme, CssBaseline } from "@mui/material";
import Login from "./pages/Login";
import MemberHomePage from "./pages/Member/MemberHomePage";
import AdminHomePage from "./pages/Admin/AdminHomePage";
import ResearcherHomePage from "./pages/Researcher/ResearcherHomePage";
import AllAgendas from "./pages/Researcher/AllAgendas";
import AgendaView from "./pages/AgendaView";
import AISettings from "./pages/Admin/AISettings";
import AgendaForm from "./pages/Researcher/ResearcherAddAgendaView";
import Navbar from "./components/Navbar";

Amplify.configure({
  API: {
    REST: {
      MyApi: {
        endpoint: import.meta.env.VITE_API_ENDPOINT,
      },
    },
    GraphQL: {
      endpoint: import.meta.env.VITE_APPSYNC_URL,
      region: import.meta.env.VITE_AWS_REGION || "ca-central-1",
      defaultAuthMode: "userPool",
    },
  },
  Auth: {
    Cognito: {
      region: import.meta.env.VITE_AWS_REGION,
      userPoolClientId: import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID,
      userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
      allowGuestAccess: false,
    },
  },
});

function App() {
  const [user, setUser] = useState(null);
  const [userGroup, setUserGroup] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const authSessionRef = useRef(null);

  const ProtectedRoute = useCallback(
    ({ allowedGroups, userGroup, element }) => {
      if (!userGroup) return null;

      const isAuthorized = userGroup.some((group) =>
        allowedGroups.includes(group)
      );

      return isAuthorized ? element : <Navigate to="/home" />;
    },
    []
  );

  // Memoize theme to prevent recreation on every render
  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          primary: {
            main: "#1976d2",
          },
          secondary: {
            main: "#dc004e",
          },
          background: {
            default: "#f8fafc",
            paper: "#ffffff",
          },
        },
        typography: {
          h6: {
            fontWeight: 600,
          },
        },
        components: {
          MuiCard: {
            styleOverrides: {
              root: {
                transition: "all 0.3s ease-in-out",
                "&:hover": {
                  transform: "translateY(-4px)",
                  boxShadow: "0 8px 25px rgba(0,0,0,0.15)",
                },
              },
            },
          },
          MuiButton: {
            styleOverrides: {
              root: {
                textTransform: "none",
              },
            },
          },
        },
      }),
    []
  );

  // Cached auth session fetch to prevent unnecessary API calls
  const fetchAuthDataCached = useCallback(async () => {
    if (authSessionRef.current) {
      return authSessionRef.current;
    }

    try {
      const session = await AuthService.getAuthSession(true); // Use caching
      if (session?.tokens?.accessToken) {
        const group = session.tokens.accessToken.payload["cognito:groups"];
        const userData = {
          user: session.tokens.accessToken.payload,
          userGroup: group || [],
        };

        authSessionRef.current = userData;
        setUser(userData.user);
        setUserGroup(userData.userGroup);
        console.log("User groups:", group);

        return userData;
      }
    } catch (error) {
      console.error("Auth session error:", error);
      // Clear cached data on error
      authSessionRef.current = null;
      setUser(null);
      setUserGroup(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuthDataCached();
  }, [fetchAuthDataCached]);

  // Memoized functions to prevent recreation on every render
  const getHomePage = useCallback(() => {
    if (!userGroup) return <Login />;

    if (userGroup.includes("admin") || userGroup.includes("techadmin")) {
      return <AdminHomePage />;
    } else if (userGroup.includes("researcher")) {
      return <ResearcherHomePage />;
    } else if (userGroup.includes("member")) {
      return <MemberHomePage />;
    } else {
      return <Login />;
    }
  }, [userGroup]);

  const getUserRole = useCallback(() => {
    if (!userGroup) return null;

    if (userGroup.includes("admin")) return "admin";
    if (userGroup.includes("researcher")) return "researcher";
    if (userGroup.includes("member")) return "member";
    return null;
  }, [userGroup]);

  // Show loading state during auth initialization
  if (isLoading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          fontSize: "18px",
          color: "#666",
        }}
      >
        Loading...
      </div>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <Navbar userRole={getUserRole()} />
        <Routes>
          <Route
            path="/"
            element={user ? <Navigate to="/home" /> : <Login />}
          />
          <Route path="/home" element={getHomePage()} />
          <Route
            path="/all-agendas"
            element={
              <ProtectedRoute
                allowedGroups={["member", "researcher"]}
                userGroup={userGroup}
                element={<AllAgendas role={getUserRole()} />}
              />
            }
          />
          <Route
            path="/ai-settings"
            element={
              <ProtectedRoute
                allowedGroups={["admin"]}
                userGroup={userGroup}
                element={<AISettings />}
              />
            }
          />
          <Route
            path="/add-agenda"
            element={
              <ProtectedRoute
                allowedGroups={["researcher"]}
                userGroup={userGroup}
                element={<AgendaForm />}
              />
            }
          />
          <Route
            path="agenda/:agendaId/collaborators"
            element={
              <ProtectedRoute
                allowedGroups={["researcher"]}
                userGroup={userGroup}
                element={
                  <AgendaView tab={"Collaborators"} role={getUserRole()} />
                }
              />
            }
          />
          <Route
            path="agenda/:agendaId/prompt-settings"
            element={
              <ProtectedRoute
                allowedGroups={["member", "researcher"]}
                userGroup={userGroup}
                element={
                  <AgendaView tab={"Prompt Settings"} role={getUserRole()} />
                }
              />
            }
          />
          <Route
            path="agenda/:agendaId/ai-settings"
            element={
              <ProtectedRoute
                allowedGroups={["researcher"]}
                userGroup={userGroup}
                element={
                  <AgendaView tab={"AI Settings"} role={getUserRole()} />
                }
              />
            }
          />
          <Route
            path="agenda/:agendaId/responses"
            element={
              <ProtectedRoute
                allowedGroups={["member", "researcher"]}
                userGroup={userGroup}
                element={<AgendaView tab={"Responses"} role={getUserRole()} />}
              />
            }
          />
          <Route
            path="agenda/:agendaId/context-documents"
            element={
              <ProtectedRoute
                allowedGroups={["member", "researcher"]}
                userGroup={userGroup}
                element={
                  <AgendaView tab={"Context Documents"} role={getUserRole()} />
                }
              />
            }
          />
          <Route
            path="agenda/:agendaId/chat"
            element={
              <ProtectedRoute
                allowedGroups={["member", "researcher"]}
                userGroup={userGroup}
                element={
                  <AgendaView tab={"Insights Generator"} role={getUserRole()} />
                }
              />
            }
          />
        </Routes>
      </Router>
    </ThemeProvider>
  );
}

export default App;
