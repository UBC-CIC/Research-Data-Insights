import { Box, Typography, CircularProgress } from "@mui/material";
import { memo } from "react";

function LoadingSpinner({
  size = "medium",
  message = "Loading...",
  fullScreen = false,
  color = "#8B5CF6",
  showMessage = true,
}) {
  const sizeMap = {
    small: {
      spinnerSize: 20,
      fontSize: "0.75rem",
      gap: 1,
      padding: 2,
    },
    medium: {
      spinnerSize: 32,
      fontSize: "0.875rem",
      gap: 2,
      padding: 3,
    },
    large: {
      spinnerSize: 48,
      fontSize: "1rem",
      gap: 2,
      padding: 4,
    },
    xlarge: {
      spinnerSize: 64,
      fontSize: "1.125rem",
      gap: 3,
      padding: 6,
    },
  };

  const config = sizeMap[size] || sizeMap.medium;

  const containerStyles = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: config.gap,
    padding: config.padding,
    ...(fullScreen && {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(255, 255, 255, 0.9)",
      backdropFilter: "blur(4px)",
      zIndex: 9999,
    }),
  };

  return (
    <Box sx={containerStyles}>
      <CircularProgress
        size={config.spinnerSize}
        sx={{
          color: color,
          animation: "spin 1s linear infinite",
          "@keyframes spin": {
            "0%": {
              transform: "rotate(0deg)",
            },
            "100%": {
              transform: "rotate(360deg)",
            },
          },
        }}
      />
      {showMessage && (
        <Typography
          variant="body2"
          sx={{
            color: "#6B7280",
            fontSize: config.fontSize,
            fontWeight: 500,
            textAlign: "center",
            userSelect: "none",
          }}
        >
          {message}
        </Typography>
      )}
    </Box>
  );
}

// Additional loading component variants for specific use cases
export function PageLoader({
  message = "Loading page...",
  fullScreen = false,
}) {
  return (
    <LoadingSpinner size="large" message={message} fullScreen={fullScreen} />
  );
}

export function InlineLoader({ message = "Loading...", size = "small" }) {
  return <LoadingSpinner size={size} message={message} showMessage={true} />;
}

export function CardLoader({ message = "Loading content..." }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 200,
        backgroundColor: "#FAFAFA",
        borderRadius: 2,
        border: "1px solid #E5E7EB",
      }}
    >
      <LoadingSpinner size="medium" message={message} />
    </Box>
  );
}

export function ButtonLoader({ size = "small" }) {
  return <LoadingSpinner size={size} showMessage={false} color="white" />;
}

// Memoize the main LoadingSpinner component
export default memo(LoadingSpinner);
