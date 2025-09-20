import { useState, useEffect } from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Menu,
  MenuItem,
} from "@mui/material";
import {
  Home as HomeIcon,
  Add as AddIcon,
  Folder as FolderIcon,
  Notifications as NotificationsIcon,
  Person as PersonIcon,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { signOut, fetchAuthSession } from "aws-amplify/auth";

const ResearcherNavbar = () => {
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState(null);
  const [notificationAnchorEl, setNotificationAnchorEl] = useState(null);
  const [username, setUsername] = useState("Username");
  const open = Boolean(anchorEl);
  const notificationOpen = Boolean(notificationAnchorEl);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const session = await fetchAuthSession();
        const token = session.tokens.idToken;

        const response = await fetch(
          `${import.meta.env.VITE_API_ENDPOINT}user`,
          {
            method: "GET",
            headers: {
              Authorization: token,
              "Content-Type": "application/json",
            },
          }
        );

        const data = await response.json();
        console.log(data);
        setUsername(`${data.first_name} ${data.last_name}`);
      } catch (error) {
        console.error("Error loading researchers:", error);
      }
    };

    loadUser();
  }, []);

  const handleClick = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };
  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleNotificationClick = (event) => {
    event.stopPropagation();
    setNotificationAnchorEl(event.currentTarget);
  };

  const handleNotificationClose = () => {
    setNotificationAnchorEl(null);
  };
  const handleSignOut = async (event) => {
    event.preventDefault();

    try {
      await signOut();
      window.location.href = "/";
    } catch (error) {
      console.error("Error signing out: ", error);
    }
  };

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        backgroundColor: "rgba(255,255,255,0.9)",
        backdropFilter: "blur(10px)",
        borderBottom: "1px solid rgba(0,0,0,0.08)",
      }}
    >
      <Toolbar sx={{ justifyContent: "space-between" }}>
        <Typography variant="h6" component="h1" sx={{ color: "text.primary" }}>
          Research Data Insights
        </Typography>

        <Box sx={{ display: "flex", gap: 0.5 }}>
          {[
            {
              icon: <HomeIcon />,
              label: "Home",
              onClick: () => navigate("/home"),
            },
            {
              icon: <AddIcon />,
              label: "New Agenda",
              onClick: () => navigate("/add-agenda"),
            },
            {
              icon: <FolderIcon />,
              label: "All Agendas",
              onClick: () => navigate("/all-agendas"),
            },
            {
              icon: <NotificationsIcon />,
              label: "Notifications",
              onClick: handleNotificationClick,
            },
            {
              icon: <PersonIcon />,
              label: username,
              onClick: handleClick,
            },
          ].map((item, index) => (
            <Button
              key={index}
              onClick={item.onClick}
              aria-controls={
                item.label === "Username" && open
                  ? "basic-menu"
                  : item.label === "Notifications" && notificationOpen
                  ? "notifications-menu"
                  : undefined
              }
              aria-haspopup={
                item.label === "Username" || item.label === "Notifications"
              }
              aria-expanded={
                item.label === "Username" && open
                  ? "true"
                  : item.label === "Notifications" && notificationOpen
                  ? "true"
                  : undefined
              }
              sx={{
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
                py: 1,
                px: 1.5,
                color: "text.secondary",
                "&:hover": {
                  color: "text.primary",
                  backgroundColor: "rgba(0,0,0,0.04)",
                },
              }}
            >
              {item.icon}
              <Typography variant="caption">{item.label}</Typography>
            </Button>
          ))}

          {/* User Profile Menu */}
          <Menu
            anchorEl={anchorEl}
            open={open}
            onClose={handleClose}
            onClick={(e) => e.stopPropagation()}
          >
            <MenuItem onClick={handleSignOut}>Logout</MenuItem>
          </Menu>

          {/* Notifications Menu */}
          <Menu
            id="notifications-menu"
            anchorEl={notificationAnchorEl}
            open={notificationOpen}
            onClose={handleNotificationClose}
            onClick={(e) => e.stopPropagation()}
            PaperProps={{
              sx: {
                maxHeight: 300,
                width: 320,
              },
            }}
          >
            <MenuItem disabled>
              <Typography variant="subtitle2" sx={{ fontWeight: "bold" }}>
                Notifications
              </Typography>
            </MenuItem>
            <MenuItem onClick={handleNotificationClose}>
              <Box>
                <Typography variant="body2">
                  New agenda created successfully
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  5 minutes ago
                </Typography>
              </Box>
            </MenuItem>
            <MenuItem onClick={handleNotificationClose}>
              <Box>
                <Typography variant="body2">
                  Member joined your research team
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  30 minutes ago
                </Typography>
              </Box>
            </MenuItem>
            <MenuItem onClick={handleNotificationClose}>
              <Box>
                <Typography variant="body2">Data analysis completed</Typography>
                <Typography variant="caption" color="text.secondary">
                  2 hours ago
                </Typography>
              </Box>
            </MenuItem>
            <MenuItem
              onClick={() => {
                handleNotificationClose();
                navigate("/notifications");
              }}
            >
              <Typography
                variant="body2"
                color="primary"
                sx={{ fontWeight: "bold" }}
              >
                View All Notifications
              </Typography>
            </MenuItem>
          </Menu>
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default ResearcherNavbar;
