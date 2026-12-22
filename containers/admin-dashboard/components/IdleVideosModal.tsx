"use client";

import { useEffect, useState } from "react";
import {
  Box,
  Typography,
  Modal,
  IconButton,
  Button,
  CircularProgress,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import OndemandVideoOutlinedIcon from "@mui/icons-material/OndemandVideoOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";

type IdleMediaMode = "video" | "image" | "off";

interface IdleVideosModalProps {
  open: boolean;
  onClose: () => void;
}

const OPTIONS: { id: IdleMediaMode; title: string; detail: string }[] = [
  {
    id: "video",
    title: "Videos",
    detail: "Play the current idle videos. This is what the other machines keep.",
  },
  {
    id: "image",
    title: "Hiring image",
    detail: "Show the hiring poster on this machine only.",
  },
  {
    id: "off",
    title: "Off",
    detail: "Leave the home screen still. No video and no poster.",
  },
];

export default function IdleVideosModal({ open, onClose }: IdleVideosModalProps) {
  const [mode, setMode] = useState<IdleMediaMode>("video");
  const [original, setOriginal] = useState<IdleMediaMode>("video");
  const [poster, setPoster] = useState("/images/thubidle.jpeg");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setIsLoading(true);
    setError(null);
    setSaveSuccess(false);
    fetch("/api/admin/idle-videos", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          const next: IdleMediaMode =
            data.mode === "image" || data.mode === "off" || data.mode === "video"
              ? data.mode
              : "video";
          setMode(next);
          setOriginal(next);
          if (typeof data.image === "string" && data.image) setPoster(data.image);
        } else {
          setError(data.error || "Failed to load idle screen setting");
        }
      })
      .catch((err: Error) => {
        setError(err.message || "Failed to load idle screen setting");
      })
      .finally(() => setIsLoading(false));
  }, [open]);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSaveSuccess(false);
    try {
      const response = await fetch("/api/admin/idle-videos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await response.json();
      if (data.success) {
        setOriginal(mode);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
      } else {
        setError(data.error || "Failed to save");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  const hasChanges = mode !== original;

  return (
    <Modal
      open={open}
      onClose={onClose}
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Box
        sx={{
          width: 560,
          maxWidth: "92vw",
          bgcolor: "white",
          borderRadius: "12px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.15)",
          outline: "none",
          border: "3px solid #2F5D46",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 3,
            py: 2,
            borderBottom: "1px solid #e0e0e0",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <OndemandVideoOutlinedIcon sx={{ fontSize: 28, color: "#2F5D46" }} />
            <Typography sx={{ fontSize: 28, fontWeight: 600, color: "#333" }}>
              Idle Screen
            </Typography>
          </Box>
          <IconButton onClick={onClose} size="small">
            <CloseIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>

        <Box sx={{ p: 3 }}>
          {isLoading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress />
            </Box>
          ) : (
            <>
              <Typography sx={{ fontSize: 16, color: "#6B7280", mb: 2, lineHeight: 1.45 }}>
                This choice stays on this machine. The other machines keep playing
                their videos until you change them on their own admin.
              </Typography>

              <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2 }}>
                {OPTIONS.map((option) => {
                  const selected = mode === option.id;
                  return (
                    <Box
                      key={option.id}
                      onClick={() => setMode(option.id)}
                      sx={{
                        display: "flex",
                        gap: 2,
                        alignItems: "center",
                        p: 1.5,
                        borderRadius: 2,
                        cursor: "pointer",
                        border: selected ? "2px solid #2F5D46" : "1px solid #e5e7eb",
                        bgcolor: selected ? "#f3f8f4" : "white",
                      }}
                    >
                      {option.id === "image" ? (
                        <Box
                          component="img"
                          src={poster}
                          alt="Hiring poster"
                          sx={{
                            width: 72,
                            height: 96,
                            objectFit: "cover",
                            borderRadius: 1,
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <Box
                          sx={{
                            width: 72,
                            height: 96,
                            borderRadius: 1,
                            bgcolor: "#eef3ef",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {option.id === "video" ? (
                            <OndemandVideoOutlinedIcon sx={{ fontSize: 32, color: "#2F5D46" }} />
                          ) : (
                            <ImageOutlinedIcon sx={{ fontSize: 32, color: "#6B7280" }} />
                          )}
                        </Box>
                      )}
                      <Box>
                        <Typography sx={{ fontSize: 20, fontWeight: 700, color: "#111" }}>
                          {option.title}
                        </Typography>
                        <Typography sx={{ fontSize: 15, color: "#4b5563", lineHeight: 1.4 }}>
                          {option.detail}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>

              {error ? (
                <Typography sx={{ color: "#c62828", fontSize: 14, mb: 2 }}>{error}</Typography>
              ) : null}
              {saveSuccess ? (
                <Typography sx={{ color: "#2e7d32", fontSize: 14, mb: 2 }}>
                  Saved for this machine. Go home to see it.
                </Typography>
              ) : null}

              <Button
                fullWidth
                variant="contained"
                disabled={!hasChanges || isSaving}
                onClick={handleSave}
                sx={{
                  py: 1.5,
                  fontSize: 18,
                  fontWeight: 700,
                  textTransform: "none",
                  bgcolor: "#2F5D46",
                  "&:hover": { bgcolor: "#244A38" },
                }}
              >
                {isSaving ? "Saving…" : "Save"}
              </Button>
            </>
          )}
        </Box>
      </Box>
    </Modal>
  );
}
