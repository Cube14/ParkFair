const { analyzeFairness } = require("../services/fairnessAnalysis");
const { societyDay } = require("../services/cycleSelection");
const { date } = require("../middleware/validateRequest");
const { ApiError } = require("../middleware/apiErrors");

async function getFairnessAnalysis(req, res) {
  const now = new Date();
  const today = societyDay(now).toISOString().slice(0, 10);
  const { from, through = today, small, big } = req.query;
  const calendarDate = value => date(value) && value.length === 10;
  if (!calendarDate(through) || through > today || (from !== undefined && (!calendarDate(from) || from > through))) {
    throw new ApiError(400, "Use ISO calendar dates on or before today in Asia/Kolkata, with from on or before through.");
  }
  const count = value => typeof value === "string" && /^\d{1,5}$/.test(value);
  let mix;
  if (small !== undefined || big !== undefined) {
    if (!count(small) || !count(big)) throw new ApiError(400, "Supply both small and big as non-negative whole counts.");
    mix = { small: Number(small), big: Number(big) };
  }
  res.json({ success: true, data: await analyzeFairness({ from, through, mix, now }) });
}

module.exports = { getFairnessAnalysis };
