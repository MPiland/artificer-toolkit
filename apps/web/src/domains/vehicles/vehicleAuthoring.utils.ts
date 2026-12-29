import type {
  VehicleAuthoringInputDto,
  VehicleAuthoredDto
} from '@artificer-toolkit/schema/subjects/vehicle'

type VehiclePropertyFormValue = {
  value: string
}

/** A saved draft may have no category yet; activation requires one. */
export type VehicleDraftPayload = Omit<VehicleAuthoringInputDto, 'category'> & {
  category?: VehicleAuthoringInputDto['category']
}

export type VehicleFormValues = Omit<VehicleDraftPayload, 'properties' | 'userId'> & {
  properties?: VehiclePropertyFormValue[]
}

interface CreateEmptyVehicleInput {
  systemId: string
}

export function createEmptyVehicle({ systemId }: CreateEmptyVehicleInput): VehicleFormValues {
  return {
    id: crypto.randomUUID(),
    label: '',
    description: '',
    status: 'DRAFT',
    details: [],
    systemId,
    properties: [],
    features: []
  }
}

export function toVehicleFormValues(
  vehicle: VehicleDraftPayload | VehicleAuthoredDto | VehicleFormValues
): VehicleFormValues {
  return {
    ...vehicle,
    description: vehicle.description ?? '',
    details: vehicle.details ?? [],
    properties: toPropertyFormValues(vehicle.properties),
    features: vehicle.features ?? []
  }
}

export function normalizeVehicleForSubmit(vehicle: VehicleFormValues): VehicleDraftPayload {
  return {
    id: vehicle.id,
    label: vehicle.label.trim(),
    description: vehicle.description ?? '',
    status: vehicle.status,
    details: vehicle.details ?? [],
    systemId: vehicle.systemId,
    category: vehicle.category,
    size: vehicle.size,
    armorClass: vehicle.armorClass,
    hitPoints: vehicle.hitPoints,
    speed: vehicle.speed,
    speedNote: vehicle.speedNote,
    crewMin: vehicle.crewMin,
    crewMax: vehicle.crewMax,
    passengerCapacity: vehicle.passengerCapacity,
    cargoCapacity: vehicle.cargoCapacity,
    cost: vehicle.cost,
    properties: (vehicle.properties ?? [])
      .map((property) => property.value.trim())
      .filter((property) => property.length > 0),
    features: vehicle.features ?? []
  }
}

function toPropertyFormValues(
  properties: VehicleAuthoringInputDto['properties'] | VehiclePropertyFormValue[] | undefined
): VehiclePropertyFormValue[] {
  if (!properties) return []

  return properties.map((property) => {
    if (typeof property === 'string') return { value: property }
    return property
  })
}
