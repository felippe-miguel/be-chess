/** Foto do jogador, ou a inicial do nome. */
interface AvatarProps {
  name: string;
  avatarUrl: string | null;
}

export function Avatar({ name, avatarUrl }: AvatarProps) {
  return avatarUrl === null ? (
    <span className="profile-avatar" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  ) : (
    <img className="profile-avatar" src={avatarUrl} alt="" />
  );
}
