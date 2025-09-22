import { useState, useEffect, useRef, memo } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Tooltip,
} from "@mui/material";
import { Close, Download, OpenInNew } from "@mui/icons-material";
import { renderAsync } from "docx-preview";
import Papa from "papaparse";
import LoadingSpinner, { InlineLoader } from "./LoadingSpinner";

function DocumentViewer({
  open,
  onClose,
  documentData,
  loading = false,
  error = null,
}) {
  const [csvData, setCsvData] = useState([]);
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvError, setCsvError] = useState(null);
  const docxContainerRef = useRef(null);

  const fetchCsvData = async (url) => {
    setCsvLoading(true);
    setCsvError(null);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch CSV: ${response.statusText}`);
      }

      const text = await response.text();

      // Parse CSV using PapaParse
      Papa.parse(text, {
        complete: (results) => {
          if (results.errors && results.errors.length > 0) {
            console.warn("CSV parsing warnings:", results.errors);
          }

          // Filter out empty rows
          const filteredData = results.data.filter((row) =>
            row.some((cell) => cell && cell.toString().trim())
          );

          setCsvData(filteredData);
        },
        error: (error) => {
          console.error("CSV parsing error:", error);
          setCsvError("Failed to parse CSV file");
        },
        skipEmptyLines: true,
        transform: (value) => value.trim(), // Trim whitespace from all cells
      });
    } catch (error) {
      console.error("Error fetching CSV:", error);
      setCsvError(`Failed to load CSV file: ${error.message}`);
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
      return <LoadingSpinner size="large" message="Loading document..." />;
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
          height="100%"
          style={{ border: "none" }}
          title={documentData.document_name}
        />
      );
    } else if (file_type === "mp3") {
      return (
        <Box
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            height: "100%",
            p: 4,
          }}
        >
          <audio controls style={{ width: "80%" }}>
            <source src={documentData.presigned_url} type="audio/mpeg" />
            Your browser does not support the audio element.
          </audio>
        </Box>
      );
    } else if (file_type === "csv") {
      if (csvLoading) {
        return <InlineLoader message="Loading CSV..." size="medium" />;
      }

      if (csvError) {
        return (
          <Box sx={{ textAlign: "center", p: 4 }}>
            <Typography color="error" variant="h6" gutterBottom>
              Error Loading CSV
            </Typography>
            <Typography color="error" sx={{ mb: 2 }}>
              {csvError}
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

      if (csvData.length === 0) {
        return (
          <Box sx={{ textAlign: "center", p: 4 }}>
            <Typography variant="h6" gutterBottom>
              Empty CSV File
            </Typography>
            <Typography color="text.secondary">
              The CSV file appears to be empty or contains no valid data.
            </Typography>
          </Box>
        );
      }

      return (
        <Box
          sx={{
            p: 2,
            height: "100%",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Box sx={{ mb: 2, flexShrink: 0 }}>
            <Typography variant="body2" color="text.secondary">
              {csvData.length > 1
                ? `${csvData.length - 1} rows`
                : "No data rows"}
              {csvData[0] && ` • ${csvData[0].length} columns`}
            </Typography>
          </Box>
          <Box
            sx={{
              flex: 1,
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <TableContainer
              component={Paper}
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                maxWidth: "100%",
                overflow: "hidden",
              }}
            >
              <Box
                sx={{
                  flex: 1,
                  overflowY: "auto",
                  overflowX: "auto",
                  "&::-webkit-scrollbar": {
                    width: 8,
                    height: 8,
                  },
                  "&::-webkit-scrollbar-track": {
                    backgroundColor: "#f1f1f1",
                    borderRadius: 4,
                  },
                  "&::-webkit-scrollbar-thumb": {
                    backgroundColor: "#c1c1c1",
                    borderRadius: 4,
                    "&:hover": {
                      backgroundColor: "#a1a1a1",
                    },
                  },
                  "&::-webkit-scrollbar-corner": {
                    backgroundColor: "#f1f1f1",
                  },
                }}
              >
                <Table size="small" stickyHeader sx={{ minWidth: 650 }}>
                  {csvData.length > 0 && (
                    <TableHead>
                      <TableRow>
                        {csvData[0].map((header, index) => {
                          // Calculate column width based on the content in this column
                          const columnContent = csvData
                            .slice(1)
                            .map((row) => row[index] || "");
                          const maxContentLength = Math.max(
                            header?.length || 0,
                            ...columnContent.map(
                              (content) => content?.length || 0
                            )
                          );

                          const getHeaderWidth = (maxLength) => {
                            if (maxLength <= 20) return 150;
                            if (maxLength <= 50) return 250;
                            if (maxLength <= 100) return 400;
                            if (maxLength <= 200) return 600;
                            return 800;
                          };

                          return (
                            <TableCell
                              key={index}
                              sx={{
                                fontWeight: "bold",
                                backgroundColor: "#f5f5f5",
                                position: "sticky",
                                top: 0,
                                zIndex: 1,
                                minWidth: getHeaderWidth(maxContentLength),
                                whiteSpace: "normal",
                                wordBreak: "break-word",
                                padding: "12px 16px",
                              }}
                            >
                              {header || `Column ${index + 1}`}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    </TableHead>
                  )}
                  <TableBody>
                    {csvData.slice(1).map((row, rowIndex) => (
                      <TableRow
                        key={rowIndex}
                        hover
                        sx={{ verticalAlign: "top" }}
                      >
                        {row.map((cell, cellIndex) => {
                          const cellContent = cell || "—";

                          // Calculate dynamic width based on content length
                          const getColumnWidth = (content) => {
                            if (!content || content === "—") return 120;
                            const contentLength = content.length;
                            if (contentLength <= 20) return 150;
                            if (contentLength <= 50) return 250;
                            if (contentLength <= 100) return 400;
                            if (contentLength <= 200) return 600;
                            return 800; // For very long content
                          };

                          return (
                            <TableCell
                              key={cellIndex}
                              sx={{
                                minWidth: getColumnWidth(cellContent),
                                maxWidth: "none", // Remove max width constraint
                                wordBreak: "break-word",
                                whiteSpace: "pre-wrap", // Preserve line breaks and allow wrapping
                                verticalAlign: "top",
                                padding: "12px 16px",
                                lineHeight: 1.5,
                              }}
                            >
                              {cellContent}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            </TableContainer>
          </Box>
        </Box>
      );
    } else if (file_type === "docx") {
      return (
        <Box
          ref={docxContainerRef}
          sx={{ p: 2, maxHeight: "100%", overflow: "auto" }}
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

      <DialogContent sx={{ p: 0, height: "80vh", overflow: "auto" }}>
        {renderDocumentContent()}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

// Memoize DocumentViewer to prevent re-renders when props haven't changed
export default memo(DocumentViewer);
