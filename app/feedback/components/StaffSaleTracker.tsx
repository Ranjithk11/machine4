"use client";

import { useState } from "react";
import { Box, Button, Dialog, IconButton, TextField, Typography } from "@mui/material";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import CloseIcon from "@mui/icons-material/Close";
import Image from "next/image";
import VirtualKeyboard from "@/components/ui/VirtualKeyboard";
import { sendStaffSaleWebhook, type PaymentTransactionInfo, type PaymentUserInfo } from "@/utils/webhook";
import type { KioskJourneyWebhook } from "@/lib/kiosk-journey";

type ProductLine = {
  id?: string;
  name?: string;
  quantity?: number;
  slotId?: string | number;
  retailPrice?: number;
  amount?: number;
  isTravelKit?: boolean;
  fulfillment?: "machine" | "agent_handoff";
};

type StaffSaleTrackerProps = {
  payment?: PaymentTransactionInfo | null;
  user?: PaymentUserInfo;
  products: ProductLine[];
  machineId?: string;
  machineName?: string;
  machineLocation?: string;
  journey?: KioskJourneyWebhook | null;
};

type Field = "name" | "staffId";

export default function StaffSaleTracker({
  payment,
  user,
  products,
  machineId,
  machineName,
  machineLocation,
  journey,
}: StaffSaleTrackerProps) {
  const staffSale = Boolean(payment?.agentName || payment?.staffAuthMethod);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [staffId, setStaffId] = useState("");
  const [field, setField] = useState<Field>("name");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!staffSale) return null;

  const close = () => {
    setOpen(false);
    setKeyboardOpen(false);
    setError("");
  };

  const onKey = (key: string) => {
    const setter = field === "name" ? setName : setStaffId;
    if (key === "backspace") {
      setter((prev) => prev.slice(0, -1));
      return;
    }
    if (key === "space") {
      if (field === "name") setter((prev) => `${prev} `);
      return;
    }
    if (key === "return") {
      setKeyboardOpen(false);
      return;
    }
    if (key === "shift" || key === "123" || key === "ABC" || key === "arrowleft" || key === "arrowright") {
      return;
    }
    setter((prev) => `${prev}${key}`);
  };

  const save = async () => {
    if (!name.trim() || !staffId.trim()) {
      setError("Enter name and ID.");
      return;
    }
    setSaving(true);
    setError("");
    const ok = await sendStaffSaleWebhook({
      completedBy: { name: name.trim(), staffId: staffId.trim() },
      user,
      products,
      transaction: payment || undefined,
      machineId,
      machineName,
      machineLocation,
      journey,
    });
    setSaving(false);
    if (!ok) {
      setError("Could not send. Try again.");
      return;
    }
    setName("");
    setStaffId("");
    close();
  };

  return (
    <>
      <IconButton
        aria-label="Staff"
        onClick={() => {
          setError("");
          setField("name");
          setKeyboardOpen(false);
          setOpen(true);
        }}
        sx={{
          width: 40,
          height: 40,
          bgcolor: "#ffffff",
          border: "1px solid #d1d5db",
          color: "#2d5a3d",
          "&:hover": { bgcolor: "#f0fdf4", borderColor: "#2d5a3d" },
        }}
      >
        <ChevronLeftRoundedIcon sx={{ fontSize: 28 }} />
      </IconButton>

      <Dialog open={open} onClose={close} fullWidth maxWidth="xs">
        <Box sx={{ position: "relative", px: 3, pt: 2.5, pb: 3 }}>
          <IconButton
            aria-label="Close"
            onClick={close}
            sx={{ position: "absolute", top: 8, right: 8, color: "#111827" }}
          >
            <CloseIcon />
          </IconButton>

          <Box sx={{ display: "flex", justifyContent: "center", mt: 1, mb: 2 }}>
            <Box sx={{ position: "relative", width: 220, height: 64 }}>
              <Image src="/wending/goldlog.svg" alt="Leaf Water" fill sizes="220px" style={{ objectFit: "contain" }} />
            </Box>
          </Box>

          <Typography sx={{ fontSize: 22, fontWeight: 700, textAlign: "center", mb: 2, color: "#111827" }}>
            Enter Staff Details
          </Typography>

          <TextField
            fullWidth
            label="Name"
            value={name}
            onFocus={() => {
              setField("name");
              setKeyboardOpen(true);
            }}
            onChange={(event) => setName(event.target.value)}
            sx={{ mb: 2 }}
            InputProps={{ sx: { fontSize: 20 } }}
            InputLabelProps={{ sx: { fontSize: 18 } }}
          />
          <TextField
            fullWidth
            label="ID"
            value={staffId}
            onFocus={() => {
              setField("staffId");
              setKeyboardOpen(true);
            }}
            onChange={(event) => setStaffId(event.target.value)}
            sx={{ mb: 2 }}
            InputProps={{ sx: { fontSize: 20 } }}
            InputLabelProps={{ sx: { fontSize: 18 } }}
          />

          {error ? (
            <Typography sx={{ color: "#b91c1c", fontSize: 16, mb: 1.5, textAlign: "center" }}>{error}</Typography>
          ) : null}

          <Button
            fullWidth
            variant="contained"
            disabled={saving}
            onClick={() => void save()}
            sx={{
              fontSize: 20,
              textTransform: "none",
              bgcolor: "#2F5D46",
              py: 1.2,
              borderRadius: 2,
              "&:hover": { bgcolor: "#244a38" },
            }}
          >
            {saving ? "Sending…" : "Send"}
          </Button>
        </Box>
        {keyboardOpen ? (
          <VirtualKeyboard
            visible
            skipApplyToActiveElement
            layout="default"
            onKeyPress={onKey}
            onClose={() => setKeyboardOpen(false)}
          />
        ) : null}
      </Dialog>
    </>
  );
}
