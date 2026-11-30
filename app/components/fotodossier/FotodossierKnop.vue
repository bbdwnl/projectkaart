<script setup lang="ts">
// Een knop om een foto te kiezen. Met camera opent de telefoon meteen de camera; zonder vraagt hij wat je wilt
// (foto maken of een foto uit de bibliotheek). Geeft het bestand door; verkleinen en opslaan doet FotodossierNieuw.
defineProps<{ camera?: boolean }>()
const emit = defineEmits<{ gekozen: [bestand: File] }>()

function kies(e: Event) {
  const veld = e.target as HTMLInputElement
  const bestand = veld.files?.[0]
  veld.value = '' // zodat dezelfde foto nog eens kiezen ook werkt
  if (bestand) emit('gekozen', bestand)
}
</script>

<template>
  <label class="fotodossier-knop">
    <input type="file" accept="image/*" :capture="camera ? 'environment' : undefined" class="verborgen" @change="kies">
    <slot />
  </label>
</template>
