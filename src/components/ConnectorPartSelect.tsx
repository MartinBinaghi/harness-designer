import { choiceKey, connectorChoices, partLabel, type ConnectorChoice, type Library } from "../model/library";
import { SearchSelect } from "./SearchSelect";

/**
 * Parte de un conector del proyecto: los conectores de dispositivos (PDM30 · A,
 * con los nombres de sus pines) y las carcasas de la biblioteca, por su nombre.
 */
export function ConnectorPartSelect({ library, partId, deviceConnectorId, onChange, placeholder, className }: {
  library: Library;
  partId: number | null;
  deviceConnectorId: number | null;
  onChange: (choice: ConnectorChoice) => void;
  placeholder?: string;
  className?: string;
}) {
  const choices = connectorChoices(library);
  return (
    <SearchSelect
      className={className}
      value={partId == null ? null : choiceKey(partId, deviceConnectorId)}
      options={choices.map((c) => ({
        value: c.key,
        label: c.label,
        detail: c.partNumber ?? undefined,
        group: c.deviceConnectorId != null ? "Device connectors" : "Connectors",
        fallback: c.searchTexts,
      }))}
      onChange={(key) => {
        const choice = choices.find((c) => c.key === key);
        if (choice) onChange(choice);
      }}
      placeholder={placeholder}
      missing={`${partLabel(library, partId)} (missing)`}
    />
  );
}
