export default {
  family: "healthbar",
  id: "barDamage",
  label: "受到伤害",
  group: "游戏血条",
  ports: ["hp", "previousHp", "deltaHp", "amountHp", "time", "characterId"],
  portNames: {
    characterId: "角色 ID（未开启为 0）",
    hp: "当前血量 %",
    previousHp: "上次血量 %",
    deltaHp: "变化百分点",
    amountHp: "变化绝对值",
    time: "时间戳",
  },
};
