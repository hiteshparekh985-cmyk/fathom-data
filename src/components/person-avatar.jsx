import Avatar from "@mui/material/Avatar";
import { hueOf, initialsOf } from "@/lib/people";

// Round badge with a person's initials, coloured by their name.
export function PersonAvatar({ name, size }) {
  return (
    <Avatar
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        fontWeight: 700,
        color: "#fff",
        bgcolor: `hsl(${hueOf(name)} 42% 40%)`,
      }}
    >
      {initialsOf(name)}
    </Avatar>
  );
}
