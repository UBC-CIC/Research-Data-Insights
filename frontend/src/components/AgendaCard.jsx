import { useState, memo } from "react";
import {
  Typography,
  Card,
  CardContent,
  CardHeader,
  Box,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import { MoreVert as MoreVertIcon } from "@mui/icons-material";

function AgendaCard({
  agenda,
  index,
  role,
  onClick,
  onDelete,
  showDeleteButton = true,
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  const handleMenuClick = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleDelete = async (event) => {
    event.stopPropagation();
    handleMenuClose();

    if (
      window.confirm(
        "Are you sure you want to delete this agenda? This action cannot be undone."
      )
    ) {
      await onDelete(agenda.id);
    }
  };

  // Utility function to truncate text and show tooltip
  const truncateText = (text, maxLength = 50) => {
    if (!text) return "";
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + "...";
  };

  const TruncatedText = ({ text, maxLength = 50, sx = {} }) => {
    const truncated = truncateText(text, maxLength);
    const needsTooltip = text && text.length > maxLength;

    if (needsTooltip) {
      return (
        <Tooltip title={text} arrow placement="top">
          <Typography
            variant="h6"
            component="h3"
            sx={{ mt: 0.5, fontWeight: 600, cursor: "help", ...sx }}
          >
            {truncated}
          </Typography>
        </Tooltip>
      );
    }

    return (
      <Typography
        variant="h6"
        component="h3"
        sx={{ mt: 0.5, fontWeight: 600, ...sx }}
      >
        {truncated}
      </Typography>
    );
  };

  return (
    <Card
      sx={{
        cursor: "pointer",
        height: "100%",
        background: "linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)",
        border: "1px solid rgba(0,0,0,0.08)",
      }}
      onClick={() => onClick(agenda.id, agenda.title)}
    >
      <CardHeader
        title={
          <Box>
            <TruncatedText text={agenda.title} maxLength={45} />
            {agenda.subtitle && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5, fontStyle: "italic" }}
              >
                {agenda.subtitle}
              </Typography>
            )}
          </Box>
        }
        action={
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {agenda.collaborationBadge && (
              <Chip
                label="Collaboration"
                size="small"
                sx={{
                  backgroundColor: "#f3e8ff",
                  color: "#7c3aed",
                  border: "1px solid #ddd6fe",
                  fontSize: "0.75rem",
                  height: "24px",
                }}
              />
            )}
            <IconButton
              onClick={handleMenuClick}
              sx={{
                opacity: 0,
                transition: "opacity 0.2s",
                ".MuiCard-root:hover &": {
                  opacity: 1,
                },
              }}
            >
              <MoreVertIcon />
            </IconButton>
          </Box>
        }
        sx={{ pb: 1 }}
      />

      <CardContent sx={{ pt: 0 }}>
        <Box sx={{ mb: 2 }}>
          <Chip
            label={`Status: ${agenda.status}`}
            size="small"
            sx={{
              backgroundColor: "#dcfce7",
              color: "#166534",
              border: "1px solid #bbf7d0",
              "&:hover": {
                backgroundColor: "#bbf7d0",
              },
            }}
          />
        </Box>

        <Box sx={{ space: 1 }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", mb: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Responses:
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {agenda.responses}
            </Typography>
          </Box>

          <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
            <Typography variant="body2" color="text.secondary">
              Context Documents:
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {agenda.contextDocuments}
            </Typography>
          </Box>

          <Box sx={{ pt: 1, borderTop: "1px solid rgba(0,0,0,0.08)" }}>
            <Typography variant="caption" color="text.secondary">
              Date Added: {agenda.dateAdded}
            </Typography>
          </Box>
        </Box>
      </CardContent>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleMenuClose}
        onClick={(e) => e.stopPropagation()}
      >
        <MenuItem onClick={() => onClick(agenda.id, agenda.title)}>
          View Details
        </MenuItem>
        {role === "researcher" && showDeleteButton && onDelete && (
          <MenuItem onClick={handleDelete} sx={{ color: "error.main" }}>
            Delete
          </MenuItem>
        )}
      </Menu>
    </Card>
  );
}

// Memoize AgendaCard to prevent re-renders when props haven't changed
export default memo(AgendaCard);
