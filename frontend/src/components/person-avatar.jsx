import Avatar from "@mui/material/Avatar";
import { hueOf, initialsOf } from "@/lib/people";

// Round badge with a person's initials, coloured by their name.
// className is passed on so that a Chip can place the badge it is given.
export function PersonAvatar({ name, size, className }) {
  return (
    <Avatar
      className={className}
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
