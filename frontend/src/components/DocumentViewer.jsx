import { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  CircularProgress,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
} from "@mui/material";
import { Close, Download, OpenInNew } from "@mui/icons-material";
import { renderAsync } from "docx-preview";

export default function DocumentViewer({
  open,
  onClose,
  documentData,
  loading = false,
  error = null,
}) {
  const [csvData, setCsvData] = useState([]);
  const [csvLoading, setCsvLoading] = useState(false);
  const docxContainerRef = useRef(null);

  const fetchCsvData = async (url) => {
    setCsvLoading(true);
    try {
      const response = await fetch(url);
      const text = await response.text();
      const rows = text.split("\n").map((row) => row.split(","));
      setCsvData(rows.filter((row) => row.some((cell) => cell.trim())));
    } catch (error) {
      console.error("Error fetching CSV:", error);
    } finally {
      setCsvLoading(false);
    }
  };

  const fetchDocxData = async (url) => {
    const response = await fetch(url);
    const blob = await response.blob();
    renderAsync(blob, docxContainerRef.current);
  };

  useEffect(() => {
    if (documentData?.file_type === "csv" && documentData?.presigned_url) {
      fetchCsvData(documentData.presigned_url);
    } else if (
      documentData?.file_type === "docx" &&
      documentData?.presigned_url
    ) {
      fetchDocxData(documentData.presigned_url);
    }
  }, [documentData]);

  const handleDownload = () => {
    if (documentData?.presigned_url) {
      const link = document.createElement("a");
      link.href = documentData.presigned_url;
      link.download = documentData.document_name;
      link.click();
    }
  };

  const handleOpenInNewTab = () => {
    if (documentData?.presigned_url) {
      window.open(documentData.presigned_url, "_blank");
    }
  };

  const renderDocumentContent = () => {
    if (loading) {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
          <CircularProgress />
        </Box>
      );
    }

    if (error) {
      return (
        <Box sx={{ textAlign: "center", p: 4 }}>
          <Typography color="error">{error}</Typography>
        </Box>
      );
    }

    if (!documentData) return null;

    const { file_type } = documentData;

    if (file_type === "pdf") {
      return (
        <iframe
          src={documentData.presigned_url}
          width="100%"
          height="600px"
          style={{ border: "none" }}
          title={documentData.document_name}
        />
      );
    } else if (file_type === "mp3") {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
          <audio controls style={{ width: "80%" }}>
            <source src={documentData.presigned_url} type="audio/mpeg" />
            Your browser does not support the audio element.
          </audio>
        </Box>
      );
    } else if (file_type === "csv") {
      if (csvLoading) {
        return (
          <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
            <CircularProgress size={24} />
            <Typography sx={{ ml: 2 }}>Loading CSV...</Typography>
          </Box>
        );
      }
      return (
        <Box sx={{ p: 2, maxHeight: "600px", overflow: "auto" }}>
          <TableContainer component={Paper}>
            <Table size="small">
              {csvData.length > 0 && (
                <TableHead>
                  <TableRow>
                    {csvData[0].map((header, index) => (
                      <TableCell key={index} sx={{ fontWeight: "bold" }}>
                        {header.trim()}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
              )}
              <TableBody>
                {csvData.slice(1).map((row, rowIndex) => (
                  <TableRow key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <TableCell key={cellIndex}>{cell.trim()}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      );
    } else if (file_type === "docx") {
      return (
        <Box
          ref={docxContainerRef}
          sx={{ p: 2, maxHeight: "600px", overflow: "auto" }}
        />
      );
    } else {
      return (
        <Box sx={{ textAlign: "center", p: 4 }}>
          <Typography variant="h6" gutterBottom>
            {documentData.document_name}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            This file type ({file_type}) cannot be previewed directly.
          </Typography>
          <Button
            variant="contained"
            startIcon={<Download />}
            onClick={handleDownload}
          >
            Download File
          </Button>
        </Box>
      );
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: { height: "90vh" },
      }}
    >
      <DialogTitle>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Typography variant="h6">
            {documentData?.document_name || "Document Viewer"}
          </Typography>
          <Box>
            {documentData && (
              <>
                <IconButton onClick={handleOpenInNewTab} size="small">
                  <OpenInNew />
                </IconButton>
                <IconButton onClick={handleDownload} size="small">
                  <Download />
                </IconButton>
              </>
            )}
            <IconButton onClick={onClose} size="small">
              <Close />
            </IconButton>
          </Box>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: 0 }}>{renderDocumentContent()}</DialogContent>

      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
