import { NextRequest, NextResponse } from "next/server";
import {
  stm32Dispense,
  getStm32Config,
  STM32_RQ_OK_PATTERN,
  STM32_RQ_ERROR_PATTERN,
  STM32_TRAY_OK_PATTERN,
  STM32_TRAY_ERROR_PATTERN,
  STM32_REOPEN_OK_PATTERN,
  STM32_REOPEN_ERROR_PATTERN,
} from "@/utils/stm32";

// POST motor control command
// Connects to real STM32 hardware via serial port
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { command } = body;

    if (!command) {
      return NextResponse.json(
        { success: false, message: "Command is required" },
        { status: 400 }
      );
    }

    // Get STM32 config
    let cfg;
    try {
      cfg = getStm32Config();
    } catch (envError) {
      console.error("STM32 config error:", envError);
      return NextResponse.json(
        { success: false, message: "STM32 not configured. Check STM32_PORT in .env.local" },
        { status: 500 }
      );
    }

    // Parse command (format: "M,slotId,action" where action is 0=test, 1=dispense)
    const parts = command.split(",");
    
    if (parts[0] === "M" && parts.length >= 3) {
      const slotId = parts[1];
      const action = parts[2] === "1" ? "dispense" : "test";
      
      console.log(`[STM32] Motor command: ${action} for slot ${slotId}`);
      
      // In mock mode, simulate success
      if (cfg.mock) {
        console.log(`[STM32 Mock] Simulating ${action} for slot ${slotId}`);

        if (action === "dispense") {
          try {
            const { adminDb } = await import("@/lib/admin-db");
            const slotNum = Number(slotId);
            if (Number.isFinite(slotNum)) {
              adminDb.updateSlotQuantity(slotNum, -1);
              console.log(`[STM32 Mock] Decremented slot ${slotNum} by 1`);
            }
          } catch (e) {
            console.warn("[STM32 Mock] Failed to decrement slot inventory:", e);
          }
        }

        return NextResponse.json({
          success: true,
          message: `Motor ${action} command sent for slot ${slotId} (mock)`,
          response: `200 OK - ${action.toUpperCase()} completed`,
          rawLines: [`[MOCK] ${action} slot ${slotId}`, "[MOCK] Request sequence finished"],
        });
      }
      
      // Send RQ command to STM32 for dispense
      if (action === "dispense") {
        try {
          const result = await stm32Dispense(cfg, slotId, {
            okPattern: STM32_RQ_OK_PATTERN,
            errorPattern: STM32_RQ_ERROR_PATTERN,
          });
          
          if (result.okLine) {
            try {
              const { adminDb } = await import("@/lib/admin-db");
              const slotNum = Number(slotId);
              if (Number.isFinite(slotNum)) {
                adminDb.updateSlotQuantity(slotNum, -1);
                console.log(`[STM32] Decremented slot ${slotNum} by 1 after successful dispense`);
              }
            } catch (e) {
              console.warn("[STM32] Dispense succeeded but failed to decrement slot inventory:", e);
            }

            return NextResponse.json({
              success: true,
              message: `Motor ${action} command sent for slot ${slotId}`,
              response: result.okLine,
              rawLines: result.rawLines,
            });
          } else if (result.errorLine) {
            return NextResponse.json({
              success: false,
              message: `STM32 error: ${result.errorLine}`,
              rawLines: result.rawLines,
            }, { status: 500 });
          }
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          console.error("[STM32] Dispense error:", error);
          return NextResponse.json({
            success: false,
            message: error.message,
          }, { status: 500 });
        }

        return NextResponse.json(
          { success: false, message: "STM32 dispense did not complete" },
          { status: 500 }
        );
      }

      // V2 test command is M<n> (or M<n>,<n+1>). It spins for 2s and does not move steppers.
      try {
        const result = await stm32Dispense(cfg, `M${slotId}`, {
          commandPrefix: "",
          okPattern: /Testing (?:single|dual) motors/i,
          errorPattern: /Invalid motor number|Unknown command|^(400|500|501)$/i,
        });
        if (result.errorLine || !result.okLine) {
          return NextResponse.json(
            {
              success: false,
              message: result.errorLine || "Motor test did not complete",
              rawLines: result.rawLines,
            },
            { status: 500 }
          );
        }
        return NextResponse.json({
          success: true,
          message: `Motor test command sent for slot ${slotId}`,
          response: result.okLine,
          rawLines: result.rawLines,
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        console.error("[STM32] Motor test error:", error);
        return NextResponse.json(
          { success: false, message: error.message },
          { status: 500 }
        );
      }
    }

    // V2 has no HOME host command. Home Machine runs TRAY: home the tray,
    // close the anti-theft door, open the access door, wait, then close it.
    if (command === "HOME" || command === "TRAY") {
      if (cfg.mock) {
        console.log("[STM32 Mock] Simulating TRAY command");
        return NextResponse.json({
          success: true,
          message: "Tray home command sent (mock)",
          response: "TRAY sequence complete",
          rawLines: ["[MOCK] TRAY sequence complete", "[MOCK] 200"],
        });
      }

      try {
        const result = await stm32Dispense(cfg, "TRAY", {
          commandPrefix: "",
          okPattern: STM32_TRAY_OK_PATTERN,
          errorPattern: STM32_TRAY_ERROR_PATTERN,
        });

        if (result.errorLine || !result.okLine) {
          return NextResponse.json(
            {
              success: false,
              message: result.errorLine || "Tray sequence did not complete",
              rawLines: result.rawLines,
            },
            { status: 500 }
          );
        }

        return NextResponse.json({
          success: true,
          message: "Tray home command sent",
          response: result.okLine,
          rawLines: result.rawLines,
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        console.error("[STM32] Home error:", error);
        return NextResponse.json({
          success: false,
          message: error.message,
        }, { status: 500 });
      }
    }

    // REOPEN: access door only. Firmware holds it open for REOPEN_DELAY (15s),
    // then prints "REOPEN complete" and 200. Stepper failure prints 500.
    if (command === "REOPEN") {
      if (cfg.mock) {
        console.log("[STM32 Mock] Simulating REOPEN command");
        return NextResponse.json({
          success: true,
          message: "Reopen command sent (mock)",
          response: "REOPEN complete",
          rawLines: [
            "[MOCK] Opening access door",
            "[MOCK] Waiting for pickup",
            "[MOCK] Closing access door",
            "[MOCK] REOPEN complete",
            "[MOCK] 200",
          ],
        });
      }
      
      try {
        const result = await stm32Dispense(cfg, "REOPEN", {
          commandPrefix: "",
          okPattern: STM32_REOPEN_OK_PATTERN,
          errorPattern: STM32_REOPEN_ERROR_PATTERN,
        });

        if (result.errorLine || !result.okLine) {
          return NextResponse.json(
            {
              success: false,
              message: result.errorLine || "REOPEN did not complete",
              rawLines: result.rawLines,
            },
            { status: 500 }
          );
        }

        return NextResponse.json({
          success: true,
          message: "Reopen command sent",
          response: result.okLine,
          rawLines: result.rawLines,
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        console.error("[STM32] Reopen error:", error);
        return NextResponse.json({
          success: false,
          message: error.message,
        }, { status: 500 });
      }
    }

    // Handle DISPENSE command (generic - no slot selected)
    if (command === "DISPENSE") {
      // In mock mode, return helpful message
      if (cfg.mock) {
        return NextResponse.json({
          success: false,
          message: "Please select a slot first before dispensing",
        }, { status: 400 });
      }
      return NextResponse.json({
        success: false,
        message: "Please select a slot first before dispensing",
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: `Command '${command}' processed`,
      response: "200 OK",
    });
  } catch (error) {
    console.error("Motor control error:", error);
    const err = error instanceof Error ? error : new Error(String(error));
    return NextResponse.json(
      { success: false, message: err.message || "Failed to send motor command" },
      { status: 500 }
    );
  }
}
