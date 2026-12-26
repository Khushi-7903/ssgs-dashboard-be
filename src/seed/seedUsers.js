import { connectDB, disconnectDB } from "../config/db.js";
import { ROLES } from "../config/constants.js";
import { User } from "../models/User.js";
import { hashPassword } from "../utils/crypto.js";

const INITIAL_USERS = [
  {
    name: "Anish Chaudhary",
    username: "anish",
    email: "anish@shraddhasurveying.com",
    password: "anish123",
    role: ROLES.OWNER,
    designation: "Co-Founder & Operations Head",
  },
  {
    name: "Pragnesh Chaudhary",
    username: "pragnesh",
    email: "pragnesh@shraddhasurveying.com",
    password: "Password@123",
    role: ROLES.OWNER,
    designation: "Co-Founder & Technical Director",
  },
  {
    name: "Jaynil Chaudhary",
    username: "jaynil",
    email: "jaynil@shraddhasurveying.com",
    password: "Password@123",
    role: ROLES.EMPLOYEE,
    designation: "Senior Surveyor",
  },
  {
    name: "Karansinh K Rathod",
    username: "karansinh",
    email: "karansinh@shraddhasurveying.com",
    password: "Password@123",
    role: ROLES.EMPLOYEE,
    designation: "Field Surveyor",
  },
];

async function seedUsers() {
  await connectDB();

  for (const item of INITIAL_USERS) {
    const passwordHash = await hashPassword(item.password);
    const existing = await User.findOne({
      $or: [{ username: item.username }, { email: item.email }],
    });

    if (existing) {
      existing.email = item.email;
      existing.role = item.role;
      existing.passwordHash = passwordHash;
      await existing.save();
      console.log(`[Seed] Updated user: ${item.username} (role: ${item.role})`);
      continue;
    }

    await User.create({
      name: item.name,
      username: item.username,
      email: item.email,
      passwordHash,
      role: item.role,
      designation: item.designation,
      isActive: true,
    });

    console.log(`[Seed] Created user: ${item.username} (role: ${item.role})`);
  }

  await disconnectDB();
  process.exit(0);
}

seedUsers().catch(async (err) => {
  console.error("[Seed] Error:", err);
  await disconnectDB();
  process.exit(1);
});
