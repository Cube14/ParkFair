import layout from "../../../mobile/src/data/parkingStudy.json";
import { useTheme } from "../context/theme";

export default function SiddhaPlan({ assigned }) {
  const { theme } = useTheme();
  const dark = theme === "dark";
  const paper = dark ? "#18181b" : "#fafafa";
  const surface = dark ? "#27272a" : "#e4e4e7";
  const road = dark ? "#3f3f46" : "#d4d4d8";
  const line = dark ? "#a1a1aa" : "#71717a";
  const text = dark ? "#fafafa" : "#18181b";
  const accent = dark ? "#b91c1c" : "#fecaca";
  const position = layout.positions.find(item => item.name === assigned);
  const footprint = ({ x, y, width, depth }, fill, extra = {}) =>
    <rect x={x} y={y} width={width} height={depth} fill={fill} stroke={line} {...extra} />;
  const label = (shape, name, options = {}) => <text x={shape.x + shape.width / 2}
    y={shape.y + shape.depth / 2} textAnchor="middle" dominantBaseline="middle" fill={text} fontSize="9" {...options}>{name}</text>;
  return <figure className="space-y-2">
    <svg className="mx-auto w-full max-w-xl rounded-xl" viewBox={`0 0 ${layout.drawing.width} ${layout.drawing.height}`}
      role="img" aria-label={`Siddha-A parking schematic. ${position ? "Highlighted assignment " + position.name + ". " : ""}Not to scale.`}>
      {footprint({ x: 0, y: 0, width: layout.drawing.width, depth: layout.drawing.height }, paper)}
      {footprint(layout.building, surface, { strokeDasharray: "5 3" })}
      {footprint(layout.otherBuilding, surface)}
      {label(layout.otherBuilding, "Other building")}
      {footprint(layout.entrance, road)}
      {label(layout.entrance, "Entrance")}
      {footprint(layout.gate, paper)}
      {label(layout.gate, "Gate")}
      {footprint(layout.aisle, road)}
      {label(layout.aisle, "Two-way driveway", {
        transform: `rotate(90 ${layout.aisle.x + layout.aisle.width / 2} ${layout.aisle.y + layout.aisle.depth / 2})`,
      })}
      {footprint(layout.walkway, surface)}
      {label(layout.walkway, "Pedestrian walkway")}
      <text x={layout.building.x + 13} y={layout.building.y + 105} fontSize="11" fill={text}>Siddha-A</text>
      <text x={layout.building.x + 13} y={layout.building.y + 119} fontSize="9" fill={text}>Covered parking</text>
      {layout.bays.map(bay => {
        const highlight = position?.physical === bay.name || position?.name === bay.name;
        const split = highlight && ["A", "B"].includes(position.position);
        return <g key={bay.name}>
          {footprint(bay, highlight && !split ? accent : paper)}
          {split && footprint(position, accent)}
          {bay.flex ? <>
            <path d={`M ${bay.x + bay.width / 2} ${bay.y + 15} v ${bay.depth - 15}`} stroke={line} strokeDasharray="3 2" />
            {label(bay, bay.name, { y: bay.y + 9, fontWeight: 700 })}
            {label({ ...bay, width: bay.width / 2 }, "A", { y: bay.y + 28 })}
            {label({ ...bay, x: bay.x + bay.width / 2, width: bay.width / 2 }, "B", { y: bay.y + 28 })}
          </> : label(bay, bay.name, { fontWeight: 700 })}
        </g>;
      })}
    </svg>
    <figcaption className="text-sm">Schematic, not to scale. A is the inner tandem position. B is nearest the driveway.</figcaption>
  </figure>;
}
