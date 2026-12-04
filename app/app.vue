<script setup lang="ts">
const route = useRoute()
// Geen balk en feedbackknop op het inlogscherm, de pagina's voor externen en de presentatie op het scherm van de afdeling.
const metBalk = computed(() => route.path !== '/login' && !route.meta.extern && !route.meta.presentatie)
// De vormgeving (Kaarten of Zakelijk) als attribuut op <html>: thema-zakelijk.css hangt daaraan.
const { thema } = useThema()
useHead({ htmlAttrs: { 'data-thema': thema } })
</script>

<template>
  <!-- De balk en de feedbackknop in een vaste schil (display: contents): zo voegt Vue ze bij het verlaten van /login
       niet in naast de pagina die op dat moment wisselt. Anders mislukt dat (insertBefore) en blijft de pagina leeg tot
       je ververst. -->
  <div class="schil"><AppBalk v-if="metBalk" /></div>
  <NuxtPage />
  <div class="schil"><AppFeedback v-if="metBalk" /></div>
  <AppToast />
  <AppBevestig />
</template>
