export default {
  family: "healthbar",
  id: "barLow",
  label: "进入低血量",
  group: "游戏血条",
  ports: ["hp", "previousHp", "deltaHp", "amountHp", "time"],
  portNames: {
    hp: "当前血量 %",
    previousHp: "上次血量 %",
    deltaHp: "变化百分点",
    amountHp: "变化绝对值",
    time: "时间戳",
  },
};
