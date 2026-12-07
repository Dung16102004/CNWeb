function toUserDTO(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone ?? null,
    status: user.status,

    roles: (user.roles || []).map((role) => ({
      id: role._id.toString(),
      code: role.code,
      name: role.name,
    })),

    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function canGrantPermissions(actorPermissions, targetPermissions) {
  const allowed = new Set(actorPermissions);

  return targetPermissions.every((permission) => allowed.has(permission));
}

module.exports = {
  toUserDTO,
  canGrantPermissions,
};
