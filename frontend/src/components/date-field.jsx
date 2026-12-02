"use client";

import { useState } from "react";
import dayjs from "dayjs";
import Box from "@mui/material/Box";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";

const ISO_DAY = "YYYY-MM-DD";

// A date input with the app's own calendar. Inside a form it sends the chosen
// day as YYYY-MM-DD under `name` (empty when no day is chosen).
// onChange (optional) is called after a day is chosen or cleared.
export function DateField({ name, label, defaultValue, sx, onChange }) {
  const [value, setValue] = useState(defaultValue ? dayjs(defaultValue, ISO_DAY) : null);
  const chosen = value?.isValid() ? value.format(ISO_DAY) : "";

  return (
    <Box sx={sx}>
      <input type="hidden" name={name} value={chosen} />
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <DatePicker
          label={label}
          value={value}
          onChange={(day) => {
            setValue(day);
            // Only whole days (or empty), not every keystroke while typing a date.
            if (!day || day.isValid()) onChange?.();
          }}
          format="DD MMM YYYY"
          slotProps={{
            textField: { size: "small", fullWidth: true },
            field: { clearable: true },
            desktopPaper: {
              variant: "outlined",
              elevation: 0,
              sx: { mt: 0.75, borderRadius: 1.5, boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14)" },
            },
          }}
        />
      </LocalizationProvider>
    </Box>
  );
}
