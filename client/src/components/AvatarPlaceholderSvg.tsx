import type { AvatarAccessoryId, AvatarCharacterId } from "../config/avatarCatalog";

interface AvatarPlaceholderSvgProps {
  characterId: AvatarCharacterId;
  accessoryId: AvatarAccessoryId;
  className?: string;
}

function CharacterShape({ id }: { id: AvatarCharacterId }) {
  switch (id) {
    case "turtle":
      return (
        <g>
          <ellipse cx="34" cy="79" rx="11" ry="8" fill="#5A9A6E" />
          <ellipse cx="86" cy="79" rx="11" ry="8" fill="#5A9A6E" />
          <circle cx="60" cy="66" r="28" fill="#5A9A6E" />
          <path d="M36 72 C36 52, 84 52, 84 72 C84 88, 36 88, 36 72 Z" fill="#3D724F" />
          <circle cx="60" cy="52" r="21" fill="#77B887" />
          <ellipse cx="60" cy="57" rx="12" ry="7" fill="#A5D9A8" />
        </g>
      );
    case "seal":
      return (
        <g>
          <ellipse cx="32" cy="81" rx="12" ry="7" fill="#8A99A8" />
          <ellipse cx="88" cy="81" rx="12" ry="7" fill="#8A99A8" />
          <ellipse cx="60" cy="66" rx="29" ry="25" fill="#B8C5D1" />
          <ellipse cx="60" cy="72" rx="19" ry="15" fill="#E3EAF0" />
          <ellipse cx="60" cy="61" rx="11" ry="7" fill="#F4F7FA" />
          <ellipse cx="60" cy="58" rx="4.2" ry="2.8" fill="#3A4450" />
        </g>
      );
    case "crab":
      return (
        <g>
          <circle cx="30" cy="54" r="10" fill="#E05A47" />
          <circle cx="90" cy="54" r="10" fill="#E05A47" />
          <path d="M26 48 L34 54 L26 59 Z" fill="#FFFFFF" opacity="0.2" />
          <path d="M94 48 L86 54 L94 59 Z" fill="#FFFFFF" opacity="0.2" />
          <rect x="33" y="47" width="54" height="40" rx="20" fill="#EE6D5B" />
          <ellipse cx="60" cy="72" rx="17" ry="10" fill="#F99F8D" />
          <circle cx="48" cy="43" r="5.5" fill="#EE6D5B" />
          <circle cx="72" cy="43" r="5.5" fill="#EE6D5B" />
        </g>
      );
    case "blob":
      return (
        <g>
          <path
            d="M32 71 C32 45, 44 36, 60 36 C76 36, 88 45, 88 71 C88 86, 76 91, 60 91 C44 91, 32 86, 32 71 Z"
            fill="#6FA8DC"
          />
          <ellipse cx="60" cy="75" rx="18" ry="11" fill="#A4CBEF" opacity="0.65" />
          <ellipse cx="47" cy="49" rx="6" ry="3.5" fill="#FFFFFF" opacity="0.45" />
        </g>
      );
    case "cat":
      return (
        <g>
          <polygon points="34,54 40,29 55,44" fill="#F2A65A" />
          <polygon points="86,54 80,29 65,44" fill="#F2A65A" />
          <polygon points="39,50 42,35 51,44" fill="#FBD2C9" />
          <polygon points="81,50 78,35 69,44" fill="#FBD2C9" />
          <ellipse cx="60" cy="67" rx="28" ry="24" fill="#F2A65A" />
          <ellipse cx="60" cy="72" rx="15" ry="11" fill="#FDE6C9" />
          <polygon points="56,64 64,64 60,69" fill="#E07A86" />
        </g>
      );
    case "duck":
      return (
        <g>
          <ellipse cx="60" cy="68" rx="27" ry="24" fill="#F6D55C" />
          <path d="M51 39 Q56 29 62 39 Q65 32 69 39" fill="#F6D55C" />
          <ellipse cx="32" cy="72" rx="7" ry="12" transform="rotate(-18 32 72)" fill="#EAB83B" />
          <ellipse cx="88" cy="72" rx="7" ry="12" transform="rotate(18 88 72)" fill="#EAB83B" />
          <ellipse cx="60" cy="69" rx="12" ry="6.5" fill="#F28C38" />
        </g>
      );
  }
}

function Eyes({ characterId, hidden }: { characterId: AvatarCharacterId; hidden: boolean }) {
  if (hidden) return null;
  const y = characterId === "turtle" ? 50 : characterId === "seal" ? 50 : characterId === "crab" ? 43 : characterId === "blob" ? 57 : characterId === "cat" ? 58 : 57;
  const dx = characterId === "crab" ? 12 : 11;
  return (
    <g>
      <circle cx={60 - dx} cy={y} r="3.4" fill="#2A313D" />
      <circle cx={60 + dx} cy={y} r="3.4" fill="#2A313D" />
      <circle cx={60 - dx - 1} cy={y - 1.2} r="1.2" fill="#FFFFFF" />
      <circle cx={60 + dx - 1} cy={y - 1.2} r="1.2" fill="#FFFFFF" />
    </g>
  );
}

function AccessoryShape({ id, characterId }: { id: AvatarAccessoryId; characterId: AvatarCharacterId }) {
  const headTop = characterId === "turtle" ? 31 : 34;
  const eyeY = characterId === "turtle" ? 50 : characterId === "seal" ? 50 : characterId === "crab" ? 43 : characterId === "blob" ? 57 : characterId === "cat" ? 58 : 57;
  switch (id) {
    case "none":
      return null;
    case "hardhat":
      return (
        <g transform={`translate(0, ${headTop - 36})`}>
          <path d="M35 44 C35 23, 85 23, 85 44 Z" fill="#F5B82E" />
          <rect x="29" y="42" width="62" height="7" rx="3.5" fill="#E09E1B" />
          <rect x="56" y="25" width="8" height="17" rx="3" fill="#FAD469" />
        </g>
      );
    case "tie":
      return (
        <g>
          <polygon points="55,75 65,75 63,81 57,81" fill="#C93B3B" />
          <polygon points="57,81 63,81 67,96 60,101 53,96" fill="#E04F4F" />
        </g>
      );
    case "detective":
      return (
        <g>
          <path d="M34 40 C38 22, 82 22, 86 40 Z" fill="#8C6D4F" />
          <ellipse cx="60" cy="40" rx="31" ry="6" fill="#6F543B" />
          <rect x="38" y="34" width="44" height="5" rx="2" fill="#4E3B2B" />
          <circle cx="88" cy="79" r="9" fill="#E8F4FA" stroke="#5D6B7A" strokeWidth="3.5" />
          <line x1="94" y1="86" x2="101" y2="94" stroke="#5D6B7A" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case "glasses_pad":
      return (
        <g>
          <circle cx="48" cy={eyeY} r="8" fill="#FFFFFF" fillOpacity="0.35" stroke="#364152" strokeWidth="3" />
          <circle cx="72" cy={eyeY} r="8" fill="#FFFFFF" fillOpacity="0.35" stroke="#364152" strokeWidth="3" />
          <line x1="56" y1={eyeY} x2="64" y2={eyeY} stroke="#364152" strokeWidth="3" />
          <rect x="74" y="72" width="22" height="27" rx="4" fill="#3B82F6" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="78" y="77" width="14" height="17" rx="2" fill="#DBEAFE" />
        </g>
      );
    case "coffee":
      return (
        <g>
          <rect x="76" y="70" width="21" height="22" rx="5" fill="#F8F5F0" stroke="#D1C7B7" strokeWidth="2" />
          <path d="M97 75 C103 75, 103 86, 97 86" fill="none" stroke="#F8F5F0" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="86.5" cy="73" rx="8" ry="2.5" fill="#7D5236" />
        </g>
      );
    case "beret":
      return (
        <g>
          <ellipse cx="56" cy="36" rx="27" ry="11" transform="rotate(-10 56 36)" fill="#B5495B" />
          <circle cx="54" cy="24" r="3.5" fill="#8C3343" />
          <ellipse cx="87" cy="83" rx="12" ry="9" fill="#E3B786" />
          <circle cx="82" cy="81" r="2.3" fill="#E05A47" />
          <circle cx="88" cy="78" r="2.3" fill="#F5B82E" />
          <circle cx="92" cy="84" r="2.3" fill="#3B82F6" />
        </g>
      );
    case "goggles":
      return (
        <g>
          <rect x="33" y={eyeY - 12} width="54" height="11" rx="5.5" fill="#475569" />
          <rect x="38" y={eyeY - 15} width="19" height="15" rx="6" fill="#7DD3FC" stroke="#334155" strokeWidth="3" />
          <rect x="63" y={eyeY - 15} width="19" height="15" rx="6" fill="#7DD3FC" stroke="#334155" strokeWidth="3" />
        </g>
      );
    case "party_hat":
      return (
        <g>
          <polygon points="43,40 60,11 77,40" fill="#7C6CE0" />
          <path d="M49 30 L71 30" stroke="#F6D55C" strokeWidth="4" />
          <circle cx="60" cy="11" r="5" fill="#F28C9D" />
        </g>
      );
    case "sunglasses":
      return (
        <g>
          <rect x="36" y={eyeY - 7} width="21" height="13" rx="5" fill="#1F2937" />
          <rect x="63" y={eyeY - 7} width="21" height="13" rx="5" fill="#1F2937" />
          <line x1="57" y1={eyeY - 2} x2="63" y2={eyeY - 2} stroke="#1F2937" strokeWidth="3.5" />
          <line x1="40" y1={eyeY - 3} x2="45" y2={eyeY + 2} stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
          <line x1="67" y1={eyeY - 3} x2="72" y2={eyeY + 2} stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>
      );
  }
}

export function AvatarPlaceholderSvg({
  characterId,
  accessoryId,
  className = "w-full h-full",
}: AvatarPlaceholderSvgProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ filter: "drop-shadow(0 0 0 #fff) drop-shadow(0 2px 0 rgba(255,255,255,0.92)) drop-shadow(0 -2px 0 rgba(255,255,255,0.92)) drop-shadow(2px 0 0 rgba(255,255,255,0.92)) drop-shadow(-2px 0 0 rgba(255,255,255,0.92))" }}
    >
      <CharacterShape id={characterId} />
      <Eyes characterId={characterId} hidden={accessoryId === "sunglasses"} />
      <AccessoryShape id={accessoryId} characterId={characterId} />
    </svg>
  );
}
