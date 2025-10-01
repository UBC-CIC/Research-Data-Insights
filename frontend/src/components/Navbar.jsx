import { useState, useEffect, memo } from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Box,
  Menu,
  MenuItem,
  Divider,
  Paper,
  Badge,
  Avatar,
  IconButton,
} from "@mui/material";
import { generateClient } from "aws-amplify/api";
import {
  Home as HomeIcon,
  Add as AddIcon,
  Folder as FolderIcon,
  Notifications as NotificationsIcon,
  Person as PersonIcon,
  Settings as SettingsIcon,
  Circle as CircleIcon,
  CheckCircle as CheckCircleIcon,
  Info as InfoIcon,
  Warning as WarningIcon,
  MarkEmailRead as MarkEmailReadIcon,
} from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import {
  signOut,
  fetchAuthSession,
  fetchUserAttributes,
} from "aws-amplify/auth";

const Navbar = ({ userRole }) => {
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState(null);
  const [notificationAnchorEl, setNotificationAnchorEl] = useState(null);
  const [username, setUsername] = useState("Username");
  const [notifications, setNotifications] = useState([]);
  const [userId, setUserId] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const open = Boolean(anchorEl);
  const notificationOpen = Boolean(notificationAnchorEl);

  // GraphQL client
  const client = generateClient();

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
        setUsername(`${data.first_name} ${data.last_name}`);
      } catch (error) {
        console.error("Error loading user:", error);
      }
    };

    if (userRole) {
      loadUser();
    }
  }, [userRole]);

  // Fetch notifications from API
  const fetchNotifications = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}user/notifications`,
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
        console.log(data);
        // Transform API data to match component format
        const transformedNotifications = data.map((notification) => ({
          id: notification.id_notification,
          message: notification.message,
          title: notification.title,
          timestamp: formatTimestamp(notification.created_at),
          type: getNotificationType(notification.metadata),
          isRead: notification.is_read,
          agendaName: notification.agenda_name,
          metadata: notification.metadata, // Already parsed as object from JSONB
        }));

        setNotifications(transformedNotifications);
      }
    } catch (error) {
      console.error("Error fetching notifications:", error);
    }
  };

  // Get user ID and setup real-time ping subscription
  useEffect(() => {
    const setupRealtimeNotifications = async () => {
      if (!userRole) return;

      try {
        // Get user ID from backend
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

        if (response.ok) {
          const userData = await response.json();
          const currentUserId = userData.user_id;
          setUserId(currentUserId);

          // Initial fetch of notifications
          await fetchNotifications();

          // Setup GraphQL subscription for ping updates (lightweight)
          const subscriptionQuery = `
            subscription OnNotificationUpdate($userId: String!) {
              onNotificationUpdate(userId: $userId) {
                userId
                timestamp
                hasNewNotifications
              }
            }
          `;

          const sub = client
            .graphql({
              query: subscriptionQuery,
              variables: { userId: currentUserId },
            })
            .subscribe({
              next: ({ data }) => {
                if (data?.onNotificationUpdate?.hasNewNotifications) {
                  console.log(
                    "Notification ping received - new notifications available"
                  );
                  // Update badge count and refresh notifications
                  fetchNotifications();
                }
              },
              error: (error) => {
                console.error("Subscription error:", error);
              },
            });

          setSubscription(sub);
        }
      } catch (error) {
        console.error("Error setting up real-time notifications:", error);
      }
    };

    setupRealtimeNotifications();

    // Cleanup subscription on unmount
    return () => {
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [userRole, notificationOpen]);

  // Helper function to format timestamp
  const formatTimestamp = (timestamp) => {
    const now = new Date();
    const notificationTime = new Date(timestamp);
    const diffInMinutes = Math.floor((now - notificationTime) / (1000 * 60));

    if (diffInMinutes < 1) return "Just now";
    if (diffInMinutes < 60) return `${diffInMinutes} minutes ago`;
    if (diffInMinutes < 1440)
      return `${Math.floor(diffInMinutes / 60)} hours ago`;
    return `${Math.floor(diffInMinutes / 1440)} days ago`;
  };

  // Helper function to get notification type from metadata
  const getNotificationType = (metadata) => {
    if (!metadata) return "info";
    return metadata.notification_type || "info";
  };

  const handleClick = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleNotificationClick = async (event) => {
    event.stopPropagation();
    setNotificationAnchorEl(event.currentTarget);

    // Fetch fresh notifications when drawer opens (ping-based approach)
    await fetchNotifications();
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

  // Don't render navbar for login page
  if (!userRole) return null;

  const getNavItems = () => {
    const commonItems = [
      {
        icon: <HomeIcon />,
        label: "Home",
        onClick: () => navigate("/home"),
      },
    ];

    const roleSpecificItems = {
      admin: [
        {
          icon: <SettingsIcon />,
          label: "AI Settings",
          onClick: () => navigate("/ai-settings"),
        },
      ],
      researcher: [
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
          icon: (
            <Badge
              badgeContent={notifications.filter((n) => !n.isRead).length}
              color="error"
              sx={{
                "& .MuiBadge-badge": {
                  fontSize: "0.6rem",
                  minWidth: "16px",
                  height: "16px",
                },
              }}
            >
              <NotificationsIcon />
            </Badge>
          ),
          label: "Notifications",
          onClick: handleNotificationClick,
        },
      ],
      member: [
        {
          icon: <FolderIcon />,
          label: "All Agendas",
          onClick: () => navigate("/all-agendas"),
        },
        {
          icon: (
            <Badge
              badgeContent={notifications.filter((n) => !n.isRead).length}
              color="error"
              sx={{
                "& .MuiBadge-badge": {
                  fontSize: "0.6rem",
                  minWidth: "16px",
                  height: "16px",
                },
              }}
            >
              <NotificationsIcon />
            </Badge>
          ),
          label: "Notifications",
          onClick: handleNotificationClick,
        },
      ],
    };

    const userMenuItem = {
      icon: <PersonIcon />,
      label: username,
      onClick: handleClick,
    };

    return [
      ...commonItems,
      ...(roleSpecificItems[userRole] || []),
      userMenuItem,
    ];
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
          {getNavItems().map((item, index) => (
            <Button
              key={index}
              onClick={item.onClick}
              aria-controls={
                item.label === username && open
                  ? "basic-menu"
                  : item.label === "Notifications" && notificationOpen
                  ? "notifications-menu"
                  : undefined
              }
              aria-haspopup={
                item.label === username || item.label === "Notifications"
              }
              aria-expanded={
                item.label === username && open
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
                maxHeight: 400,
                width: 380,
                borderRadius: 2,
                boxShadow: "0 8px 32px rgba(0, 0, 0, 0.12)",
                border: "1px solid rgba(0, 0, 0, 0.08)",
              },
            }}
            transformOrigin={{ horizontal: "right", vertical: "top" }}
            anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
          >
            {/* Header */}
            <Box
              sx={{
                p: 2,
                borderBottom: "1px solid rgba(0, 0, 0, 0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Typography variant="h6" sx={{ fontWeight: 600 }}>
                Notifications
              </Typography>
              <IconButton
                size="small"
                onClick={async () => {
                  try {
                    const session = await fetchAuthSession();
                    const token = session.tokens.idToken;

                    const response = await fetch(
                      `${import.meta.env.VITE_API_ENDPOINT}user/notifications`,
                      {
                        method: "PATCH",
                        headers: {
                          Authorization: token,
                          "Content-Type": "application/json",
                        },
                        body: JSON.stringify({ action: "mark_all_read" }),
                      }
                    );

                    if (response.ok) {
                      // Refresh notifications from server to get latest data
                      fetchNotifications();
                    }
                  } catch (error) {
                    console.error(
                      "Error marking notifications as read:",
                      error
                    );
                  }
                }}
                sx={{ color: "primary.main" }}
              >
                <MarkEmailReadIcon fontSize="small" />
              </IconButton>
            </Box>

            {/* Notifications List */}
            <Box sx={{ maxHeight: 300, overflow: "auto" }}>
              {notifications.length > 0 ? (
                notifications.map((notification, index) => {
                  const getNotificationIcon = (type) => {
                    switch (type) {
                      case "success":
                        return (
                          <CheckCircleIcon
                            sx={{ color: "success.main", fontSize: 20 }}
                          />
                        );
                      case "error":
                        return (
                          <WarningIcon
                            sx={{ color: "warning.main", fontSize: 20 }}
                          />
                        );
                      case "info":
                      default:
                        return (
                          <InfoIcon sx={{ color: "info.main", fontSize: 20 }} />
                        );
                    }
                  };

                  return (
                    <Box key={notification.id}>
                      <MenuItem
                        onClick={handleNotificationClose}
                        sx={{
                          p: 2,
                          alignItems: "flex-start",
                          backgroundColor: notification.isRead
                            ? "transparent"
                            : "action.hover",
                          "&:hover": {
                            backgroundColor: "action.selected",
                          },
                          whiteSpace: "normal",
                          wordWrap: "break-word",
                          maxWidth: "100%",
                          overflow: "hidden",
                        }}
                      >
                        <Box sx={{ mr: 2, mt: 0.5 }}>
                          {getNotificationIcon(notification.type)}
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: notification.isRead ? 600 : 700,
                              mb: 0.5,
                              lineHeight: 1.4,
                              wordWrap: "break-word",
                              overflowWrap: "break-word",
                            }}
                          >
                            {notification.title}
                          </Typography>
                          {notification.agendaName && (
                            <Typography
                              variant="caption"
                              sx={{
                                backgroundColor: "primary.main",
                                color: "white",
                                px: 1,
                                py: 0.25,
                                borderRadius: 1,
                                fontSize: "0.7rem",
                                fontWeight: 500,
                                display: "inline-block",
                                mb: 1,
                                maxWidth: "100%",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              📋 {notification.agendaName}
                            </Typography>
                          )}
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            sx={{
                              fontSize: "0.8rem",
                              mb: 1,
                              lineHeight: 1.3,
                              wordWrap: "break-word",
                              overflowWrap: "break-word",
                            }}
                          >
                            {notification.message}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ fontSize: "0.75rem" }}
                          >
                            {notification.timestamp}
                          </Typography>
                        </Box>
                        {!notification.isRead && (
                          <CircleIcon
                            sx={{
                              color: "primary.main",
                              fontSize: 8,
                              ml: 1,
                              mt: 1,
                            }}
                          />
                        )}
                      </MenuItem>
                      {index < notifications.length - 1 && (
                        <Divider sx={{ ml: 6 }} />
                      )}
                    </Box>
                  );
                })
              ) : (
                <Box sx={{ p: 3, textAlign: "center" }}>
                  <NotificationsIcon
                    sx={{
                      fontSize: 48,
                      color: "text.disabled",
                      mb: 1,
                    }}
                  />
                  <Typography variant="body2" color="text.secondary">
                    No notifications yet
                  </Typography>
                </Box>
              )}
            </Box>
          </Menu>
        </Box>
      </Toolbar>
    </AppBar>
  );
};

// Memoize Navbar to prevent re-renders when userRole prop hasn't changed
export default memo(Navbar);
